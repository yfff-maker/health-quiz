import {
  BmiCategory,
  HealthAssessment,
  Subscription,
  SubscriptionStatus,
} from "@prisma/client";
import {
  AssessmentInput,
  MacrosBreakdown,
  ProjectionPoint,
  WeeklyPlan,
} from "@/server/domain/health-assessment.engine";

/**
 * Fields that MUST NEVER appear in non-member (PREVIEW) API responses.
 * Exported so automated tests can assert deep key absence across the entire JSON payload.
 */
export const PROTECTED_ASSESSMENT_FIELDS = [
  "bmr",
  "tdee",
  "dailyCalorieTarget",
  "macros",
  "weeklyRateKg",
  "projectedGoalDate",
  "projectionCurve",
  "weeklyPlan",
] as const;

export type ProtectedAssessmentField =
  (typeof PROTECTED_ASSESSMENT_FIELDS)[number];

export interface PreviewResultDto {
  accessLevel: "PREVIEW";
  sessionId: string;
  subscriptionStatus: SubscriptionStatus;
  isPaid: false;
  assessmentStale: boolean;
  calculatedAt: string;
  preview: {
    bmi: number;
    bmiCategory: BmiCategory;
    summaryText: string;
    estimatedWeeksRange: string;
    currentWeightKg: number;
    goal: AssessmentInput["goal"];
  };
  paywall: {
    required: true;
    message: string;
    lockedFields: readonly ProtectedAssessmentField[];
    upgradeEndpoint: string;
  };
}

export interface FullResultDto {
  accessLevel: "FULL";
  sessionId: string;
  subscriptionStatus: "ACTIVE";
  isPaid: true;
  assessmentStale: boolean;
  calculatedAt: string;
  assessment: {
    algorithmVersion: string;
    bmi: number;
    bmiCategory: BmiCategory;
    bmr: number;
    tdee: number;
    dailyCalorieTarget: number;
    macros: MacrosBreakdown;
    weeklyRateKg: number;
    estimatedWeeks: number;
    projectedGoalDate: string;
    projectionCurve: ProjectionPoint[];
    weeklyPlan: WeeklyPlan;
    summaryText: string;
    inputSnapshot: AssessmentInput;
  };
}

export type AssessmentResultDto = PreviewResultDto | FullResultDto;

export function resolveEffectiveSubscriptionStatus(
  subscription: Pick<Subscription, "subscriptionStatus" | "expiresAt"> | null,
  now: Date = new Date()
): SubscriptionStatus {
  if (!subscription) {
    return SubscriptionStatus.FREE;
  }
  if (
    subscription.subscriptionStatus === SubscriptionStatus.ACTIVE &&
    subscription.expiresAt &&
    subscription.expiresAt.getTime() <= now.getTime()
  ) {
    return SubscriptionStatus.EXPIRED;
  }
  return subscription.subscriptionStatus;
}

function formatDateOnlyIso(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function buildEstimatedWeeksRange(estimatedWeeks: number): string {
  if (estimatedWeeks <= 4) {
    return "4–6 weeks";
  }
  const low = Math.max(4, estimatedWeeks - 2);
  const high = estimatedWeeks + 2;
  return `${low}–${high} weeks`;
}

/**
 * Whitelist-only serializer enforcing server-side access control.
 * Non-members physically do not receive protected fields in the JSON payload.
 */
export function serializeAssessmentResult(params: {
  sessionId: string;
  assessmentStale: boolean;
  assessment: HealthAssessment;
  subscription: Pick<Subscription, "subscriptionStatus" | "expiresAt"> | null;
  now?: Date;
}): AssessmentResultDto {
  const now = params.now ?? new Date();
  const effectiveStatus = resolveEffectiveSubscriptionStatus(
    params.subscription,
    now
  );
  const snapshot = params.assessment.inputSnapshot as unknown as AssessmentInput;
  const bmiNumber = Number(params.assessment.bmi);

  if (effectiveStatus !== SubscriptionStatus.ACTIVE) {
    return {
      accessLevel: "PREVIEW",
      sessionId: params.sessionId,
      subscriptionStatus: effectiveStatus,
      isPaid: false,
      assessmentStale: params.assessmentStale,
      calculatedAt: params.assessment.calculatedAt.toISOString(),
      preview: {
        bmi: bmiNumber,
        bmiCategory: params.assessment.bmiCategory,
        summaryText: params.assessment.summaryText,
        estimatedWeeksRange: buildEstimatedWeeksRange(
          params.assessment.estimatedWeeks
        ),
        currentWeightKg: snapshot.weightKg,
        goal: snapshot.goal,
      },
      paywall: {
        required: true,
        message:
          effectiveStatus === SubscriptionStatus.EXPIRED
            ? "Your subscription has expired. Renew to unlock your full weight projection curve and nutrition plan."
            : "Upgrade to unlock your personalized weight projection curve, exact goal date, daily calorie & macro targets, and weekly plan.",
        lockedFields: PROTECTED_ASSESSMENT_FIELDS,
        upgradeEndpoint: "POST /pay",
      },
    };
  }

  return {
    accessLevel: "FULL",
    sessionId: params.sessionId,
    subscriptionStatus: SubscriptionStatus.ACTIVE,
    isPaid: true,
    assessmentStale: params.assessmentStale,
    calculatedAt: params.assessment.calculatedAt.toISOString(),
    assessment: {
      algorithmVersion: params.assessment.algorithmVersion,
      bmi: bmiNumber,
      bmiCategory: params.assessment.bmiCategory,
      bmr: params.assessment.bmr,
      tdee: params.assessment.tdee,
      dailyCalorieTarget: params.assessment.dailyCalorieTarget,
      macros: params.assessment.macros as unknown as MacrosBreakdown,
      weeklyRateKg: Number(params.assessment.weeklyRateKg),
      estimatedWeeks: params.assessment.estimatedWeeks,
      projectedGoalDate: formatDateOnlyIso(params.assessment.projectedGoalDate),
      projectionCurve: params.assessment
        .projectionCurve as unknown as ProjectionPoint[],
      weeklyPlan: params.assessment.weeklyPlan as unknown as WeeklyPlan,
      summaryText: params.assessment.summaryText,
      inputSnapshot: snapshot,
    },
  };
}
