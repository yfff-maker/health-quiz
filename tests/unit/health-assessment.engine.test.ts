import { describe, expect, it } from "vitest";
import { BmiCategory } from "@prisma/client";
import {
  AssessmentInput,
  calculateHealthAssessment,
  classifyBmi,
} from "@/server/domain/health-assessment.engine";
import { AppError } from "@/server/errors/app-error";

const REF_DATE = new Date("2026-12-22T00:00:00.000Z");

const baseLoseWeightInput: AssessmentInput = {
  gender: "female",
  goal: "lose_weight",
  age: 29,
  heightCm: 166,
  weightKg: 68,
  targetWeightKg: 58,
  activityLevel: "moderate",
};

describe("HealthAssessmentEngine — Unit & Boundary Tests", () => {
  describe("BMI classification boundaries", () => {
    it("classifies exact WHO BMI thresholds accurately", () => {
      expect(classifyBmi(18.4)).toBe(BmiCategory.UNDERWEIGHT);
      expect(classifyBmi(18.5)).toBe(BmiCategory.NORMAL);
      expect(classifyBmi(24.9)).toBe(BmiCategory.NORMAL);
      expect(classifyBmi(25.0)).toBe(BmiCategory.OVERWEIGHT);
      expect(classifyBmi(29.9)).toBe(BmiCategory.OVERWEIGHT);
      expect(classifyBmi(30.0)).toBe(BmiCategory.OBESE);
    });
  });

  describe("Core metabolic calculations & deterministic projection", () => {
    it("computes accurate BMI, BMR, TDEE, calorie deficit, and deterministic goal date for weight loss", () => {
      const result = calculateHealthAssessment(baseLoseWeightInput, REF_DATE);

      // 68 / (1.66^2) = 24.677 -> 24.7
      expect(result.bmi).toBe(24.7);
      expect(result.bmiCategory).toBe(BmiCategory.NORMAL);
      // Mifflin-St Jeor female: 680 + 1037.5 - 145 - 161 = 1411.5 -> 1412
      expect(result.bmr).toBe(1412);
      // 1411.5 * 1.55 = 2187.825 -> 2188
      expect(result.tdee).toBe(2188);
      // 2188 - 500 = 1688 (> 1200 floor)
      expect(result.dailyCalorieTarget).toBe(1688);
      // 500 * 7 / 7700 = 0.4545 -> -0.45 kg/week
      expect(result.weeklyRateKg).toBe(-0.45);
      // ceil(10 / 0.45) = 23 weeks -> 161 days after 2026-12-22 = 2027-06-01
      expect(result.estimatedWeeks).toBe(23);
      expect(result.projectedGoalDateIso).toBe("2027-06-01");

      // Projection curve starts at current weight and ends at target weight
      expect(result.projectionCurve[0]?.expectedWeightKg).toBe(68);
      expect(result.projectionCurve[0]?.date).toBe("2026-12-22");
      const lastPoint =
        result.projectionCurve[result.projectionCurve.length - 1];
      expect(lastPoint?.expectedWeightKg).toBe(58);
      expect(lastPoint?.date).toBe("2027-06-01");

      // Strictly non-increasing curve for weight loss
      for (let i = 1; i < result.projectionCurve.length; i++) {
        expect(result.projectionCurve[i]!.expectedWeightKg).toBeLessThanOrEqual(
          result.projectionCurve[i - 1]!.expectedWeightKg
        );
      }
    });

    it("enforces physiological minimum calorie safety floor (1200 female / 1500 male / 1350 other)", () => {
      const petiteFemale = calculateHealthAssessment(
        {
          gender: "female",
          goal: "lose_weight",
          age: 55,
          heightCm: 152,
          weightKg: 52,
          targetWeightKg: 48,
          activityLevel: "sedentary",
        },
        REF_DATE
      );
      expect(petiteFemale.dailyCalorieTarget).toBe(1200);

      const leanMale = calculateHealthAssessment(
        {
          gender: "male",
          goal: "lose_weight",
          age: 65,
          heightCm: 162,
          weightKg: 60,
          targetWeightKg: 55,
          activityLevel: "sedentary",
        },
        REF_DATE
      );
      expect(leanMale.dailyCalorieTarget).toBe(1500);

      const nonBinary = calculateHealthAssessment(
        {
          gender: "other",
          goal: "lose_weight",
          age: 60,
          heightCm: 155,
          weightKg: 55,
          targetWeightKg: 50,
          activityLevel: "sedentary",
        },
        REF_DATE
      );
      expect(nonBinary.dailyCalorieTarget).toBe(1350);
    });

    it("computes muscle-gain surplus and positive weekly rate correctly", () => {
      const result = calculateHealthAssessment(
        {
          gender: "male",
          goal: "gain_muscle",
          age: 26,
          heightCm: 178,
          weightKg: 66,
          targetWeightKg: 72,
          activityLevel: "active",
          dietPreference: "high_protein",
        },
        REF_DATE
      );

      expect(result.dailyCalorieTarget).toBe(result.tdee + 300);
      expect(result.weeklyRateKg).toBeGreaterThan(0);
      expect(result.macros.proteinGrams).toBeGreaterThan(200);
      expect(
        result.projectionCurve[result.projectionCurve.length - 1]
          ?.expectedWeightKg
      ).toBe(72);
    });

    it("supports maintenance goal cleanly without artificial ±3kg restriction", () => {
      const sameWeight = calculateHealthAssessment(
        {
          gender: "other",
          goal: "maintain",
          age: 34,
          heightCm: 170,
          weightKg: 65,
          targetWeightKg: 65,
          activityLevel: "light",
        },
        REF_DATE
      );

      expect(sameWeight.weeklyRateKg).toBe(0);
      expect(sameWeight.estimatedWeeks).toBe(4);
      expect(sameWeight.dailyCalorieTarget).toBe(sameWeight.tdee);
      expect(sameWeight.projectedGoalDateIso).toBe("2027-01-19");

      const mildRecomp = calculateHealthAssessment(
        {
          gender: "female",
          goal: "maintain",
          age: 30,
          heightCm: 168,
          weightKg: 65,
          targetWeightKg: 60,
          activityLevel: "moderate",
        },
        REF_DATE
      );
      expect(mildRecomp.estimatedWeeks).toBeGreaterThanOrEqual(4);
      expect(mildRecomp.dailyCalorieTarget).toBe(mildRecomp.tdee);
    });

    it("accepts exact inclusive boundary values (age 16/100, height 100/250, weight 30/300)", () => {
      const minEdge = calculateHealthAssessment(
        {
          gender: "female",
          goal: "maintain",
          age: 16,
          heightCm: 100,
          weightKg: 30,
          targetWeightKg: 30,
          activityLevel: "sedentary",
        },
        REF_DATE
      );
      expect(minEdge.bmi).toBe(30.0);

      const maxEdge = calculateHealthAssessment(
        {
          gender: "male",
          goal: "lose_weight",
          age: 100,
          heightCm: 250,
          weightKg: 240,
          targetWeightKg: 210,
          activityLevel: "very_active",
        },
        REF_DATE
      );
      expect(maxEdge.bmi).toBe(38.4);
      expect(maxEdge.estimatedWeeks).toBeGreaterThan(0);
    });
  });

  describe("Invalid, extreme, and missing inputs", () => {
    it.each([
      ["NaN height", { ...baseLoseWeightInput, heightCm: Number.NaN }],
      ["Infinity weight", { ...baseLoseWeightInput, weightKg: Number.POSITIVE_INFINITY }],
      ["-Infinity targetWeight", { ...baseLoseWeightInput, targetWeightKg: Number.NEGATIVE_INFINITY }],
      ["zero height", { ...baseLoseWeightInput, heightCm: 0 }],
      ["negative weight", { ...baseLoseWeightInput, weightKg: -65 }],
      ["age below 16", { ...baseLoseWeightInput, age: 15 }],
      ["age above 100", { ...baseLoseWeightInput, age: 101 }],
      ["non-integer age", { ...baseLoseWeightInput, age: 28.5 }],
      ["height below 100", { ...baseLoseWeightInput, heightCm: 99.9 }],
      ["height above 250", { ...baseLoseWeightInput, heightCm: 250.1 }],
      ["weight below 30", { ...baseLoseWeightInput, weightKg: 29.9 }],
      ["weight above 300", { ...baseLoseWeightInput, weightKg: 300.1 }],
      ["missing gender", { ...baseLoseWeightInput, gender: undefined as unknown as AssessmentInput["gender"] }],
      ["missing activityLevel", { ...baseLoseWeightInput, activityLevel: "" as unknown as AssessmentInput["activityLevel"] }],
    ])("rejects %s with 400 VALIDATION_ERROR", (_label, badInput) => {
      expect(() =>
        calculateHealthAssessment(badInput, REF_DATE)
      ).toThrowError(AppError);

      try {
        calculateHealthAssessment(badInput, REF_DATE);
      } catch (err) {
        expect(err).toBeInstanceOf(AppError);
        expect((err as AppError).statusCode).toBe(400);
        expect((err as AppError).code).toBe("VALIDATION_ERROR");
      }
    });

    it("rejects invalid referenceDate", () => {
      expect(() =>
        calculateHealthAssessment(baseLoseWeightInput, new Date("invalid"))
      ).toThrowError(AppError);
    });
  });

  describe("Contradictory & medically unsafe goals (422 UNREALISTIC_GOAL)", () => {
    it.each([
      [
        "lose_weight with targetWeightKg > weightKg",
        { ...baseLoseWeightInput, goal: "lose_weight" as const, weightKg: 65, targetWeightKg: 70 },
      ],
      [
        "lose_weight with targetWeightKg === weightKg",
        { ...baseLoseWeightInput, goal: "lose_weight" as const, weightKg: 65, targetWeightKg: 65 },
      ],
      [
        "lose_weight with negligible delta (< 0.5kg)",
        { ...baseLoseWeightInput, goal: "lose_weight" as const, weightKg: 65, targetWeightKg: 64.7 },
      ],
      [
        "lose_weight exceeding 45% body weight loss",
        { ...baseLoseWeightInput, goal: "lose_weight" as const, heightCm: 170, weightKg: 140, targetWeightKg: 70 },
      ],
      [
        "gain_muscle with targetWeightKg <= weightKg",
        { ...baseLoseWeightInput, goal: "gain_muscle" as const, weightKg: 65, targetWeightKg: 60 },
      ],
      [
        "medically unsafe underweight target BMI (< 16.0)",
        { ...baseLoseWeightInput, goal: "lose_weight" as const, heightCm: 180, weightKg: 62, targetWeightKg: 48 },
      ],
      [
        "medically unsafe obese target BMI (> 40.0)",
        { ...baseLoseWeightInput, goal: "gain_muscle" as const, heightCm: 160, weightKg: 100, targetWeightKg: 110 },
      ],
    ])("blocks %s with 422 UNREALISTIC_GOAL", (_label, badGoalInput) => {
      try {
        calculateHealthAssessment(badGoalInput, REF_DATE);
        expect.fail("Expected calculateHealthAssessment to throw UNREALISTIC_GOAL");
      } catch (err) {
        expect(err).toBeInstanceOf(AppError);
        expect((err as AppError).statusCode).toBe(422);
        expect((err as AppError).code).toBe("UNREALISTIC_GOAL");
      }
    });
  });
});
