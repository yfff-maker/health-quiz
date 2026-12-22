import {
  PaymentStatus,
  Prisma,
  PrismaClient,
  SessionStatus,
  SubscriptionStatus,
} from "@prisma/client";
import {
  AssessmentInput,
  calculateHealthAssessment,
} from "../src/server/domain/health-assessment.engine";

const prisma = new PrismaClient();

export const DEMO_PAID_USER_ID = "10000000-0000-4000-8000-000000000001";
export const DEMO_PAID_SESSION_ID = "11111111-1111-4111-8111-111111111111";

export const DEMO_FREE_USER_ID = "20000000-0000-4000-8000-000000000002";
export const DEMO_FREE_SESSION_ID = "22222222-2222-4222-8222-222222222222";

const DEMO_INPUT: AssessmentInput = {
  gender: "female",
  goal: "lose_weight",
  age: 29,
  heightCm: 166,
  weightKg: 68,
  targetWeightKg: 58,
  activityLevel: "moderate",
  dietPreference: "high_protein",
  targetZones: ["core", "legs"],
};

const DEMO_STEPS = [
  { key: "gender", order: 0, payload: { gender: DEMO_INPUT.gender } },
  { key: "goal", order: 1, payload: { goal: DEMO_INPUT.goal } },
  {
    key: "body_metrics",
    order: 2,
    payload: {
      age: DEMO_INPUT.age,
      heightCm: DEMO_INPUT.heightCm,
      weightKg: DEMO_INPUT.weightKg,
    },
  },
  {
    key: "target_weight",
    order: 3,
    payload: { targetWeightKg: DEMO_INPUT.targetWeightKg },
  },
  {
    key: "activity_level",
    order: 4,
    payload: { activityLevel: DEMO_INPUT.activityLevel },
  },
  {
    key: "preferences",
    order: 5,
    payload: {
      dietPreference: DEMO_INPUT.dietPreference,
      targetZones: DEMO_INPUT.targetZones,
      motivation: "Feel energized and build a consistent routine",
    },
  },
];

async function upsertDemoProfile(params: {
  userId: string;
  sessionId: string;
  isPaid: boolean;
}) {
  const referenceDate = new Date("2026-12-22T00:00:00.000Z");
  const calc = calculateHealthAssessment(DEMO_INPUT, referenceDate);

  await prisma.$transaction(async (tx) => {
    await tx.user.upsert({
      where: { id: params.userId },
      create: { id: params.userId },
      update: {},
    });

    await tx.subscription.upsert({
      where: { userId: params.userId },
      create: {
        userId: params.userId,
        subscriptionStatus: params.isPaid
          ? SubscriptionStatus.ACTIVE
          : SubscriptionStatus.FREE,
        planCode: params.isPaid ? "monthly_pro" : null,
        activatedAt: params.isPaid ? referenceDate : null,
        expiresAt: params.isPaid ? new Date("2099-12-31T23:59:59.000Z") : null,
      },
      update: {
        subscriptionStatus: params.isPaid
          ? SubscriptionStatus.ACTIVE
          : SubscriptionStatus.FREE,
        planCode: params.isPaid ? "monthly_pro" : null,
        activatedAt: params.isPaid ? referenceDate : null,
        expiresAt: params.isPaid ? new Date("2099-12-31T23:59:59.000Z") : null,
      },
    });

    await tx.quizSession.upsert({
      where: { id: params.sessionId },
      create: {
        id: params.sessionId,
        userId: params.userId,
        flowVersion: "v1",
        status: SessionStatus.COMPLETED,
        currentStep: "preferences",
        maxReachedStep: 5,
        assessmentStale: false,
        completedAt: referenceDate,
      },
      update: {
        status: SessionStatus.COMPLETED,
        currentStep: "preferences",
        maxReachedStep: 5,
        assessmentStale: false,
        completedAt: referenceDate,
      },
    });

    for (const step of DEMO_STEPS) {
      await tx.quizStepResponse.upsert({
        where: {
          sessionId_stepKey: {
            sessionId: params.sessionId,
            stepKey: step.key,
          },
        },
        create: {
          sessionId: params.sessionId,
          stepKey: step.key,
          stepOrder: step.order,
          payload: step.payload as Prisma.InputJsonValue,
          revision: 1,
        },
        update: {
          stepOrder: step.order,
          payload: step.payload as Prisma.InputJsonValue,
        },
      });
    }

    await tx.healthAssessment.upsert({
      where: { sessionId: params.sessionId },
      create: {
        sessionId: params.sessionId,
        userId: params.userId,
        algorithmVersion: calc.algorithmVersion,
        inputSnapshot: DEMO_INPUT as unknown as Prisma.InputJsonValue,
        bmi: new Prisma.Decimal(calc.bmi.toFixed(1)),
        bmiCategory: calc.bmiCategory,
        bmr: calc.bmr,
        tdee: calc.tdee,
        dailyCalorieTarget: calc.dailyCalorieTarget,
        macros: calc.macros as unknown as Prisma.InputJsonValue,
        weeklyRateKg: new Prisma.Decimal(calc.weeklyRateKg.toFixed(2)),
        estimatedWeeks: calc.estimatedWeeks,
        projectedGoalDate: calc.projectedGoalDate,
        projectionCurve: calc.projectionCurve as unknown as Prisma.InputJsonValue,
        weeklyPlan: calc.weeklyPlan as unknown as Prisma.InputJsonValue,
        summaryText: calc.summaryText,
        calculatedAt: referenceDate,
      },
      update: {
        algorithmVersion: calc.algorithmVersion,
        inputSnapshot: DEMO_INPUT as unknown as Prisma.InputJsonValue,
        bmi: new Prisma.Decimal(calc.bmi.toFixed(1)),
        bmiCategory: calc.bmiCategory,
        bmr: calc.bmr,
        tdee: calc.tdee,
        dailyCalorieTarget: calc.dailyCalorieTarget,
        macros: calc.macros as unknown as Prisma.InputJsonValue,
        weeklyRateKg: new Prisma.Decimal(calc.weeklyRateKg.toFixed(2)),
        estimatedWeeks: calc.estimatedWeeks,
        projectedGoalDate: calc.projectedGoalDate,
        projectionCurve: calc.projectionCurve as unknown as Prisma.InputJsonValue,
        weeklyPlan: calc.weeklyPlan as unknown as Prisma.InputJsonValue,
        summaryText: calc.summaryText,
        calculatedAt: referenceDate,
      },
    });

    if (params.isPaid) {
      await tx.paymentEvent.upsert({
        where: { idempotencyKey: `seed-paid:${params.sessionId}` },
        create: {
          userId: params.userId,
          sessionId: params.sessionId,
          idempotencyKey: `seed-paid:${params.sessionId}`,
          provider: "mock_gateway",
          planCode: "monthly_pro",
          amountCents: 1999,
          currency: "USD",
          status: PaymentStatus.SUCCEEDED,
          rawPayload: {
            source: "seed",
            sessionId: params.sessionId,
            planCode: "monthly_pro",
          },
        },
        update: {},
      });
    }
  });
}

async function main() {
  await upsertDemoProfile({
    userId: DEMO_PAID_USER_ID,
    sessionId: DEMO_PAID_SESSION_ID,
    isPaid: true,
  });

  await upsertDemoProfile({
    userId: DEMO_FREE_USER_ID,
    sessionId: DEMO_FREE_SESSION_ID,
    isPaid: false,
  });

  console.log("Seed completed:");
  console.log(`  Paid demo sessionId: ${DEMO_PAID_SESSION_ID}`);
  console.log(`  Free demo sessionId: ${DEMO_FREE_SESSION_ID}`);
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
