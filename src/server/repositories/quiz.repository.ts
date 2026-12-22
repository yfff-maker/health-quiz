import crypto from "node:crypto";
import {
  PaymentStatus,
  Prisma,
  PrismaClient,
  SessionStatus,
  SubscriptionStatus,
} from "@prisma/client";
import { prisma as defaultPrisma } from "@/server/db/prisma";
import {
  AssessmentCalculation,
  AssessmentInput,
} from "@/server/domain/health-assessment.engine";
import { QUIZ_STEPS, StepKey } from "@/server/validators/quiz.schemas";

export class QuizRepository {
  constructor(private readonly db: PrismaClient = defaultPrisma) {}

  async createUserAndSession(flowVersion: string) {
    return this.db.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          subscription: {
            create: {
              subscriptionStatus: SubscriptionStatus.FREE,
            },
          },
        },
        include: {
          subscription: true,
        },
      });

      const session = await tx.quizSession.create({
        data: {
          userId: user.id,
          flowVersion,
          status: SessionStatus.IN_PROGRESS,
          currentStep: QUIZ_STEPS[0].key,
          maxReachedStep: 0,
        },
      });

      return {
        user,
        subscription: user.subscription!,
        session,
      };
    });
  }

  async findSessionWithDetails(sessionId: string) {
    return this.db.quizSession.findUnique({
      where: { id: sessionId },
      include: {
        user: {
          include: {
            subscription: true,
          },
        },
        stepResponses: {
          orderBy: { stepOrder: "asc" },
        },
        assessment: true,
      },
    });
  }

  /**
   * Concurrency-safe atomic UPSERT on (session_id, step_key).
   * Uses PostgreSQL ON CONFLICT DO UPDATE and GREATEST(max_reached_step, ...)
   * so out-of-order, duplicate, or simultaneous requests never cause P2002 races or lost updates.
   */
  async upsertStepResponseAtomic(params: {
    sessionId: string;
    stepKey: StepKey;
    stepOrder: number;
    nextStepKey: StepKey;
    payload: Prisma.InputJsonValue;
  }) {
    const newRowId = crypto.randomUUID();
    const payloadJson = JSON.stringify(params.payload);

    return this.db.$transaction(async (tx) => {
      const existingSession = await tx.quizSession.findUnique({
        where: { id: params.sessionId },
        select: { id: true, status: true },
      });

      if (!existingSession) {
        return null;
      }

      const upsertedRows = await tx.$queryRaw<
        Array<{
          id: string;
          step_key: string;
          step_order: number;
          payload: Prisma.JsonValue;
          revision: number;
          updated_at: Date;
        }>
      >`
        INSERT INTO quiz_step_responses (id, session_id, step_key, step_order, payload, revision, created_at, updated_at)
        VALUES (
          ${newRowId}::uuid,
          ${params.sessionId}::uuid,
          ${params.stepKey},
          ${params.stepOrder},
          ${payloadJson}::jsonb,
          1,
          NOW(),
          NOW()
        )
        ON CONFLICT (session_id, step_key)
        DO UPDATE SET
          payload = EXCLUDED.payload,
          step_order = EXCLUDED.step_order,
          revision = quiz_step_responses.revision + 1,
          updated_at = NOW()
        RETURNING id, step_key, step_order, payload, revision, updated_at
      `;

      const nextOrder = Math.min(QUIZ_STEPS.length - 1, params.stepOrder + 1);

      const updatedSessions = await tx.$queryRaw<
        Array<{
          id: string;
          status: SessionStatus;
          current_step: string;
          max_reached_step: number;
          assessment_stale: boolean;
          updated_at: Date;
        }>
      >`
        UPDATE quiz_sessions
        SET
          max_reached_step = GREATEST(max_reached_step, ${nextOrder}),
          current_step = CASE
            WHEN ${nextOrder} >= max_reached_step THEN ${params.nextStepKey}
            ELSE current_step
          END,
          assessment_stale = CASE
            WHEN status = 'COMPLETED' THEN true
            ELSE assessment_stale
          END,
          updated_at = NOW()
        WHERE id = ${params.sessionId}::uuid
        RETURNING id, status, current_step, max_reached_step, assessment_stale, updated_at
      `;

      return {
        step: upsertedRows[0]!,
        session: updatedSessions[0]!,
      };
    });
  }

  async saveAssessmentAndCompleteSession(params: {
    sessionId: string;
    userId: string;
    inputSnapshot: AssessmentInput;
    calculation: AssessmentCalculation;
    completedAt: Date;
  }) {
    const { sessionId, userId, inputSnapshot, calculation, completedAt } =
      params;

    return this.db.$transaction(async (tx) => {
      const assessment = await tx.healthAssessment.upsert({
        where: { sessionId },
        create: {
          sessionId,
          userId,
          algorithmVersion: calculation.algorithmVersion,
          inputSnapshot: inputSnapshot as unknown as Prisma.InputJsonValue,
          bmi: new Prisma.Decimal(calculation.bmi.toFixed(1)),
          bmiCategory: calculation.bmiCategory,
          bmr: calculation.bmr,
          tdee: calculation.tdee,
          dailyCalorieTarget: calculation.dailyCalorieTarget,
          macros: calculation.macros as unknown as Prisma.InputJsonValue,
          weeklyRateKg: new Prisma.Decimal(calculation.weeklyRateKg.toFixed(2)),
          estimatedWeeks: calculation.estimatedWeeks,
          projectedGoalDate: calculation.projectedGoalDate,
          projectionCurve:
            calculation.projectionCurve as unknown as Prisma.InputJsonValue,
          weeklyPlan: calculation.weeklyPlan as unknown as Prisma.InputJsonValue,
          summaryText: calculation.summaryText,
          calculatedAt: completedAt,
        },
        update: {
          algorithmVersion: calculation.algorithmVersion,
          inputSnapshot: inputSnapshot as unknown as Prisma.InputJsonValue,
          bmi: new Prisma.Decimal(calculation.bmi.toFixed(1)),
          bmiCategory: calculation.bmiCategory,
          bmr: calculation.bmr,
          tdee: calculation.tdee,
          dailyCalorieTarget: calculation.dailyCalorieTarget,
          macros: calculation.macros as unknown as Prisma.InputJsonValue,
          weeklyRateKg: new Prisma.Decimal(calculation.weeklyRateKg.toFixed(2)),
          estimatedWeeks: calculation.estimatedWeeks,
          projectedGoalDate: calculation.projectedGoalDate,
          projectionCurve:
            calculation.projectionCurve as unknown as Prisma.InputJsonValue,
          weeklyPlan: calculation.weeklyPlan as unknown as Prisma.InputJsonValue,
          summaryText: calculation.summaryText,
          calculatedAt: completedAt,
        },
      });

      const session = await tx.quizSession.update({
        where: { id: sessionId },
        data: {
          status: SessionStatus.COMPLETED,
          assessmentStale: false,
          completedAt,
          maxReachedStep: QUIZ_STEPS.length - 1,
        },
      });

      const subscription = await tx.subscription.findUnique({
        where: { userId },
      });

      return { assessment, session, subscription };
    });
  }

  async recordMockPaymentIdempotent(params: {
    sessionId: string;
    userId: string;
    idempotencyKey: string;
    planCode: string;
    amountCents: number;
    currency: string;
    expiresAt: Date;
    rawPayload: Prisma.InputJsonValue;
    now: Date;
  }) {
    const attemptTx = async () =>
      this.db.$transaction(async (tx) => {
        const existingEvent = await tx.paymentEvent.findUnique({
          where: { idempotencyKey: params.idempotencyKey },
        });

        if (existingEvent) {
          const subscription = await tx.subscription.findUnique({
            where: { userId: params.userId },
          });
          return {
            paymentEvent: existingEvent,
            subscription: subscription!,
            idempotentReplay: true,
          };
        }

        const paymentEvent = await tx.paymentEvent.create({
          data: {
            userId: params.userId,
            sessionId: params.sessionId,
            idempotencyKey: params.idempotencyKey,
            provider: "mock_gateway",
            planCode: params.planCode,
            amountCents: params.amountCents,
            currency: params.currency,
            status: PaymentStatus.SUCCEEDED,
            rawPayload: params.rawPayload,
          },
        });

        const subscription = await tx.subscription.upsert({
          where: { userId: params.userId },
          create: {
            userId: params.userId,
            subscriptionStatus: SubscriptionStatus.ACTIVE,
            planCode: params.planCode,
            activatedAt: params.now,
            expiresAt: params.expiresAt,
          },
          update: {
            subscriptionStatus: SubscriptionStatus.ACTIVE,
            planCode: params.planCode,
            activatedAt: params.now,
            expiresAt: params.expiresAt,
          },
        });

        return {
          paymentEvent,
          subscription,
          idempotentReplay: false,
        };
      });

    try {
      return await attemptTx();
    } catch (err) {
      // Handle simultaneous duplicate /pay webhook hitting UNIQUE(idempotency_key)
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        const existingEvent = await this.db.paymentEvent.findUnique({
          where: { idempotencyKey: params.idempotencyKey },
        });
        const subscription = await this.db.subscription.findUnique({
          where: { userId: params.userId },
        });
        if (existingEvent && subscription) {
          return {
            paymentEvent: existingEvent,
            subscription,
            idempotentReplay: true,
          };
        }
      }
      throw err;
    }
  }
}
