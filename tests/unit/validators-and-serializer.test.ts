import { describe, expect, it } from "vitest";
import { BmiCategory, HealthAssessment, Prisma, SubscriptionStatus } from "@prisma/client";
import {
  PROTECTED_ASSESSMENT_FIELDS,
  resolveEffectiveSubscriptionStatus,
  serializeAssessmentResult,
} from "@/server/serializers/assessment.serializer";
import {
  parseSessionId,
  parseStepKey,
  parseStepPayload,
  payRequestSchema,
} from "@/server/validators/quiz.schemas";
import { AppError } from "@/server/errors/app-error";

function collectAllObjectKeys(obj: unknown, out = new Set<string>()): Set<string> {
  if (!obj || typeof obj !== "object") return out;
  if (Array.isArray(obj)) {
    for (const item of obj) collectAllObjectKeys(item, out);
    return out;
  }
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    out.add(k);
    collectAllObjectKeys(v, out);
  }
  return out;
}

const mockAssessment: HealthAssessment = {
  id: "33333333-3333-4333-8333-333333333333",
  sessionId: "44444444-4444-4444-8444-444444444444",
  userId: "55555555-5555-4555-8555-555555555555",
  algorithmVersion: "v1.0",
  inputSnapshot: {
    gender: "female",
    goal: "lose_weight",
    age: 29,
    heightCm: 166,
    weightKg: 68,
    targetWeightKg: 58,
    activityLevel: "moderate",
  },
  bmi: new Prisma.Decimal("24.7"),
  bmiCategory: BmiCategory.NORMAL,
  bmr: 1412,
  tdee: 2188,
  dailyCalorieTarget: 1688,
  macros: { proteinGrams: 139, carbsGrams: 169, fatGrams: 51 },
  weeklyRateKg: new Prisma.Decimal("-0.45"),
  estimatedWeeks: 23,
  projectedGoalDate: new Date("2027-06-01T00:00:00.000Z"),
  projectionCurve: [
    { week: 0, date: "2026-12-22", expectedWeightKg: 68 },
    { week: 23, date: "2027-06-01", expectedWeightKg: 58 },
  ],
  weeklyPlan: {
    focus: "Sustainable Fat Loss",
    workoutsPerWeek: 4,
    sessionMinutes: 35,
    hydrationLiters: 2.2,
    recommendations: ["Eat protein"],
  },
  summaryText: "Your current BMI is 24.7 (healthy normal range).",
  calculatedAt: new Date("2026-12-22T00:00:00.000Z"),
  updatedAt: new Date("2026-12-22T00:00:00.000Z"),
};

describe("Strict Zod Validators & Anti-Injection", () => {
  it("blocks SQL injection and non-UUID sessionIds", () => {
    expect(() => parseSessionId("' OR 1=1 --")).toThrowError(AppError);
    expect(() => parseSessionId("not-a-uuid")).toThrowError(AppError);
    expect(() => parseSessionId("")).toThrowError(AppError);
  });

  it("blocks unknown stepKeys", () => {
    expect(() => parseStepKey("admin_override")).toThrowError(AppError);
    expect(() => parseStepKey("body_metrics; DROP TABLE users;")).toThrowError(AppError);
  });

  it("blocks mass assignment (extra unapproved fields) and string-to-number coercion", () => {
    expect(() =>
      parseStepPayload("gender", {
        gender: "female",
        subscriptionStatus: "ACTIVE",
      })
    ).toThrowError(AppError);

    expect(() =>
      parseStepPayload("body_metrics", {
        age: "29",
        heightCm: "166",
        weightKg: "68",
      })
    ).toThrowError(AppError);

    expect(() =>
      parseStepPayload("body_metrics", {
        age: 29,
        heightCm: 166,
        weightKg: Number.POSITIVE_INFINITY,
      })
    ).toThrowError(AppError);
  });

  it("rejects malformed idempotencyKey or injected extra fields in /pay", () => {
    const res = payRequestSchema.safeParse({
      sessionId: "44444444-4444-4444-8444-444444444444",
      planCode: "monthly_pro",
      idempotencyKey: "bad key with spaces; DROP TABLE",
    });
    expect(res.success).toBe(false);

    const extraField = payRequestSchema.safeParse({
      sessionId: "44444444-4444-4444-8444-444444444444",
      amountCents: 1, // client must not be able to override price!
    });
    expect(extraField.success).toBe(false);
  });
});

describe("Assessment Serializer — Whitelist Access Control & Zero Leakage", () => {
  const now = new Date("2026-12-22T12:00:00.000Z");

  it("physically omits ALL protected fields for FREE users", () => {
    const dto = serializeAssessmentResult({
      sessionId: mockAssessment.sessionId,
      assessmentStale: false,
      assessment: mockAssessment,
      subscription: { subscriptionStatus: SubscriptionStatus.FREE, expiresAt: null },
      now,
    });

    expect(dto.accessLevel).toBe("PREVIEW");
    expect(dto.isPaid).toBe(false);
    expect(dto.subscriptionStatus).toBe("FREE");

    const allKeys = collectAllObjectKeys(dto);
    for (const field of PROTECTED_ASSESSMENT_FIELDS) {
      expect(allKeys.has(field)).toBe(false);
    }

    const rawJson = JSON.stringify(dto);
    expect(rawJson).not.toContain("2027-06-01");
    expect(rawJson).not.toContain("1688");
    expect(rawJson).not.toContain("2188");
  });

  it("automatically downgrades EXPIRED subscriptions to PREVIEW with zero protected keys", () => {
    const expiredSub = {
      subscriptionStatus: SubscriptionStatus.ACTIVE,
      expiresAt: new Date("2026-12-21T00:00:00.000Z"),
    };
    expect(resolveEffectiveSubscriptionStatus(expiredSub, now)).toBe(
      SubscriptionStatus.EXPIRED
    );

    const dto = serializeAssessmentResult({
      sessionId: mockAssessment.sessionId,
      assessmentStale: false,
      assessment: mockAssessment,
      subscription: expiredSub,
      now,
    });

    expect(dto.accessLevel).toBe("PREVIEW");
    expect(dto.subscriptionStatus).toBe("EXPIRED");
    const allKeys = collectAllObjectKeys(dto);
    for (const field of PROTECTED_ASSESSMENT_FIELDS) {
      expect(allKeys.has(field)).toBe(false);
    }
  });

  it("returns FULL assessment payload for ACTIVE unexpired members", () => {
    const dto = serializeAssessmentResult({
      sessionId: mockAssessment.sessionId,
      assessmentStale: false,
      assessment: mockAssessment,
      subscription: {
        subscriptionStatus: SubscriptionStatus.ACTIVE,
        expiresAt: new Date("2027-01-22T00:00:00.000Z"),
      },
      now,
    });

    expect(dto.accessLevel).toBe("FULL");
    expect(dto.isPaid).toBe(true);
    if (dto.accessLevel === "FULL") {
      expect(dto.assessment.dailyCalorieTarget).toBe(1688);
      expect(dto.assessment.projectedGoalDate).toBe("2027-06-01");
      expect(dto.assessment.projectionCurve).toHaveLength(2);
      expect(dto.assessment.macros.proteinGrams).toBe(139);
    }
  });
});
