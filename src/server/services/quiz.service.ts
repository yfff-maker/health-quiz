import { Prisma, SessionStatus, SubscriptionStatus } from "@prisma/client";
import {
  AssessmentInput,
  calculateHealthAssessment,
} from "@/server/domain/health-assessment.engine";
import { AppError } from "@/server/errors/app-error";
import { QuizRepository } from "@/server/repositories/quiz.repository";
import {
  AssessmentResultDto,
  resolveEffectiveSubscriptionStatus,
  serializeAssessmentResult,
} from "@/server/serializers/assessment.serializer";
import {
  PLAN_CATALOG,
  QUIZ_STEPS,
  REQUIRED_STEP_KEYS,
  STEP_META_BY_KEY,
  StepKey,
  StepPayloadMap,
  createSessionRequestSchema,
  parseSessionId,
  parseStepKey,
  parseStepPayload,
  payRequestSchema,
} from "@/server/validators/quiz.schemas";

export interface SessionProgressDto {
  sessionId: string;
  userId: string;
  flowVersion: string;
  status: SessionStatus;
  currentStep: StepKey;
  maxReachedStep: number;
  completedSteps: StepKey[];
  missingRequiredSteps: StepKey[];
  assessmentStale: boolean;
  hasAssessment: boolean;
  subscriptionStatus: SubscriptionStatus;
  steps: Partial<StepPayloadMap>;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface SaveStepResultDto {
  sessionId: string;
  stepKey: StepKey;
  revision: number;
  status: SessionStatus;
  currentStep: StepKey;
  maxReachedStep: number;
  assessmentStale: boolean;
  savedAt: string;
}

export interface PayResultDto {
  sessionId: string;
  userId: string;
  paymentId: string;
  idempotencyKey: string;
  idempotentReplay: boolean;
  planCode: string;
  amountCents: number;
  currency: string;
  subscriptionStatus: SubscriptionStatus;
  activatedAt: string | null;
  expiresAt: string | null;
}

export class QuizService {
  constructor(private readonly repo: QuizRepository = new QuizRepository()) {}

  async createSession(rawBody?: unknown) {
    const parsed = createSessionRequestSchema.safeParse(rawBody ?? {});
    if (!parsed.success) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        "Invalid session creation payload.",
        parsed.error.flatten()
      );
    }

    const flowVersion = parsed.data.flowVersion ?? "v1";
    const { user, subscription, session } =
      await this.repo.createUserAndSession(flowVersion);

    return {
      sessionId: session.id,
      userId: user.id,
      flowVersion: session.flowVersion,
      status: session.status,
      currentStep: session.currentStep as StepKey,
      maxReachedStep: session.maxReachedStep,
      subscriptionStatus: subscription.subscriptionStatus,
      createdAt: session.createdAt.toISOString(),
    };
  }

  async getSessionProgress(
    rawSessionId: unknown,
    now: Date = new Date()
  ): Promise<SessionProgressDto> {
    const sessionId = parseSessionId(rawSessionId);
    const session = await this.repo.findSessionWithDetails(sessionId);

    if (!session) {
      throw new AppError(
        404,
        "SESSION_NOT_FOUND",
        `Quiz session "${sessionId}" was not found.`
      );
    }

    const steps: Partial<StepPayloadMap> = {};
    const completedSteps: StepKey[] = [];

    for (const row of session.stepResponses) {
      const key = row.stepKey as StepKey;
      completedSteps.push(key);
      (steps as Record<string, unknown>)[key] = row.payload;
    }

    const completedSet = new Set(completedSteps);
    const missingRequiredSteps = REQUIRED_STEP_KEYS.filter(
      (k) => !completedSet.has(k)
    );

    const effectiveSubStatus = resolveEffectiveSubscriptionStatus(
      session.user.subscription,
      now
    );

    return {
      sessionId: session.id,
      userId: session.userId,
      flowVersion: session.flowVersion,
      status: session.status,
      currentStep: session.currentStep as StepKey,
      maxReachedStep: session.maxReachedStep,
      completedSteps,
      missingRequiredSteps,
      assessmentStale: session.assessmentStale,
      hasAssessment: session.assessment !== null,
      subscriptionStatus: effectiveSubStatus,
      steps,
      createdAt: session.createdAt.toISOString(),
      updatedAt: session.updatedAt.toISOString(),
      completedAt: session.completedAt ? session.completedAt.toISOString() : null,
    };
  }

  async saveStep(
    rawSessionId: unknown,
    rawStepKey: unknown,
    rawPayload: unknown
  ): Promise<SaveStepResultDto> {
    const sessionId = parseSessionId(rawSessionId);
    const stepKey = parseStepKey(rawStepKey);
    const validatedPayload = parseStepPayload(stepKey, rawPayload);

    const meta = STEP_META_BY_KEY[stepKey];
    const nextStepIndex = Math.min(QUIZ_STEPS.length - 1, meta.order + 1);
    const nextStepKey = QUIZ_STEPS[nextStepIndex]!.key;

    const result = await this.repo.upsertStepResponseAtomic({
      sessionId,
      stepKey,
      stepOrder: meta.order,
      nextStepKey,
      payload: validatedPayload as unknown as Prisma.InputJsonValue,
    });

    if (!result) {
      throw new AppError(
        404,
        "SESSION_NOT_FOUND",
        `Quiz session "${sessionId}" was not found.`
      );
    }

    return {
      sessionId: result.session.id,
      stepKey,
      revision: result.step.revision,
      status: result.session.status,
      currentStep: result.session.current_step as StepKey,
      maxReachedStep: result.session.max_reached_step,
      assessmentStale: result.session.assessment_stale,
      savedAt: result.step.updated_at.toISOString(),
    };
  }

  async submitSession(
    rawSessionId: unknown,
    referenceDate: Date = new Date()
  ): Promise<AssessmentResultDto> {
    const sessionId = parseSessionId(rawSessionId);
    const session = await this.repo.findSessionWithDetails(sessionId);

    if (!session) {
      throw new AppError(
        404,
        "SESSION_NOT_FOUND",
        `Quiz session "${sessionId}" was not found.`
      );
    }

    const stepMap = new Map<StepKey, unknown>();
    for (const row of session.stepResponses) {
      stepMap.set(row.stepKey as StepKey, row.payload);
    }

    const missingSteps = REQUIRED_STEP_KEYS.filter((k) => !stepMap.has(k));
    if (missingSteps.length > 0) {
      throw new AppError(
        422,
        "INCOMPLETE_STEPS",
        `Cannot submit quiz: missing required steps (${missingSteps.join(", ")}).`,
        { missingSteps }
      );
    }

    // Re-validate stored payloads with strict schemas before computing
    const genderPayload = parseStepPayload("gender", stepMap.get("gender"));
    const goalPayload = parseStepPayload("goal", stepMap.get("goal"));
    const bodyPayload = parseStepPayload(
      "body_metrics",
      stepMap.get("body_metrics")
    );
    const targetPayload = parseStepPayload(
      "target_weight",
      stepMap.get("target_weight")
    );
    const activityPayload = parseStepPayload(
      "activity_level",
      stepMap.get("activity_level")
    );
    const prefPayload = stepMap.has("preferences")
      ? parseStepPayload("preferences", stepMap.get("preferences"))
      : undefined;

    const input: AssessmentInput = {
      gender: genderPayload.gender,
      goal: goalPayload.goal,
      age: bodyPayload.age,
      heightCm: bodyPayload.heightCm,
      weightKg: bodyPayload.weightKg,
      targetWeightKg: targetPayload.targetWeightKg,
      activityLevel: activityPayload.activityLevel,
      dietPreference: prefPayload?.dietPreference,
      targetZones: prefPayload?.targetZones,
    };

    const calculation = calculateHealthAssessment(input, referenceDate);

    const { assessment, session: updatedSession, subscription } =
      await this.repo.saveAssessmentAndCompleteSession({
        sessionId: session.id,
        userId: session.userId,
        inputSnapshot: input,
        calculation,
        completedAt: referenceDate,
      });

    return serializeAssessmentResult({
      sessionId: updatedSession.id,
      assessmentStale: updatedSession.assessmentStale,
      assessment,
      subscription,
      now: referenceDate,
    });
  }

  async getAssessmentResult(
    rawSessionId: unknown,
    now: Date = new Date()
  ): Promise<AssessmentResultDto> {
    const sessionId = parseSessionId(rawSessionId);
    const session = await this.repo.findSessionWithDetails(sessionId);

    if (!session) {
      throw new AppError(
        404,
        "SESSION_NOT_FOUND",
        `Quiz session "${sessionId}" was not found.`
      );
    }

    if (!session.assessment) {
      throw new AppError(
        409,
        "ASSESSMENT_NOT_READY",
        "Health assessment has not been calculated yet. Complete all required steps and call POST /api/v1/sessions/:sessionId/submit first."
      );
    }

    return serializeAssessmentResult({
      sessionId: session.id,
      assessmentStale: session.assessmentStale,
      assessment: session.assessment,
      subscription: session.user.subscription,
      now,
    });
  }

  async processMockPayment(
    rawBody: unknown,
    now: Date = new Date()
  ): Promise<PayResultDto> {
    const parsed = payRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        "Invalid payment callback payload.",
        parsed.error.flatten()
      );
    }

    const { sessionId, planCode } = parsed.data;
    const session = await this.repo.findSessionWithDetails(sessionId);
    if (!session) {
      throw new AppError(
        404,
        "SESSION_NOT_FOUND",
        `Quiz session "${sessionId}" was not found.`
      );
    }

    const plan = PLAN_CATALOG[planCode];
    const idempotencyKey =
      parsed.data.idempotencyKey ?? `mock-pay:${sessionId}:${planCode}`;
    const expiresAt = new Date(
      now.getTime() + plan.durationDays * 24 * 60 * 60 * 1000
    );

    const { paymentEvent, subscription, idempotentReplay } =
      await this.repo.recordMockPaymentIdempotent({
        sessionId: session.id,
        userId: session.userId,
        idempotencyKey,
        planCode,
        amountCents: plan.amountCents,
        currency: plan.currency,
        expiresAt,
        rawPayload: parsed.data as unknown as Prisma.InputJsonValue,
        now,
      });

    return {
      sessionId: session.id,
      userId: session.userId,
      paymentId: paymentEvent.id,
      idempotencyKey: paymentEvent.idempotencyKey,
      idempotentReplay,
      planCode: paymentEvent.planCode,
      amountCents: paymentEvent.amountCents,
      currency: paymentEvent.currency,
      subscriptionStatus: subscription.subscriptionStatus,
      activatedAt: subscription.activatedAt
        ? subscription.activatedAt.toISOString()
        : null,
      expiresAt: subscription.expiresAt
        ? subscription.expiresAt.toISOString()
        : null,
    };
  }
}

export const quizService = new QuizService();
