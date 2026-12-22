import { BmiCategory } from "@prisma/client";
import { AppError } from "@/server/errors/app-error";
import {
  ActivityLevel,
  DietPreference,
  Gender,
  Goal,
  activityLevelEnum,
  dietPreferenceEnum,
  genderEnum,
  goalEnum,
} from "@/server/validators/quiz.schemas";

export const ALGORITHM_VERSION = "v1.0";

export interface AssessmentInput {
  gender: Gender;
  goal: Goal;
  age: number;
  heightCm: number;
  weightKg: number;
  targetWeightKg: number;
  activityLevel: ActivityLevel;
  dietPreference?: DietPreference;
  targetZones?: string[];
}

export interface MacrosBreakdown {
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
}

export interface ProjectionPoint {
  week: number;
  date: string; // YYYY-MM-DD (UTC)
  expectedWeightKg: number;
  milestone?: string;
}

export interface WeeklyPlan {
  focus: string;
  workoutsPerWeek: number;
  sessionMinutes: number;
  hydrationLiters: number;
  recommendations: string[];
}

export interface AssessmentCalculation {
  algorithmVersion: string;
  bmi: number;
  bmiCategory: BmiCategory;
  bmr: number;
  tdee: number;
  dailyCalorieTarget: number;
  macros: MacrosBreakdown;
  weeklyRateKg: number;
  estimatedWeeks: number;
  projectedGoalDate: Date;
  projectedGoalDateIso: string;
  projectionCurve: ProjectionPoint[];
  weeklyPlan: WeeklyPlan;
  summaryText: string;
}

const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

const CALORIE_FLOOR_BY_GENDER: Record<Gender, number> = {
  female: 1200,
  male: 1500,
  other: 1350,
};

const KCAL_PER_KG = 7700;
const MIN_SAFE_TARGET_BMI = 16.0;
const MAX_SAFE_TARGET_BMI = 40.0;
const MAX_SAFE_CHANGE_RATIO = 0.45;
const MIN_MEANINGFUL_DELTA_KG = 0.5;
const MAX_MAINTAIN_DELTA_KG = 3.0;

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function formatUtcDate(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addDaysUtc(baseDate: Date, days: number): Date {
  const utcMidnight = new Date(
    Date.UTC(
      baseDate.getUTCFullYear(),
      baseDate.getUTCMonth(),
      baseDate.getUTCDate()
    )
  );
  utcMidnight.setUTCDate(utcMidnight.getUTCDate() + days);
  return utcMidnight;
}

export function classifyBmi(bmi: number): BmiCategory {
  if (bmi < 18.5) return BmiCategory.UNDERWEIGHT;
  if (bmi < 25) return BmiCategory.NORMAL;
  if (bmi < 30) return BmiCategory.OVERWEIGHT;
  return BmiCategory.OBESE;
}

function assertFiniteInRange(
  value: number,
  min: number,
  max: number,
  field: string,
  mustBeInteger = false
): void {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      `${field} must be a valid finite number.`
    );
  }
  if (mustBeInteger && !Number.isInteger(value)) {
    throw new AppError(400, "VALIDATION_ERROR", `${field} must be an integer.`);
  }
  if (value < min || value > max) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      `${field} must be between ${min} and ${max}.`
    );
  }
}

export function validateAssessmentInput(input: AssessmentInput): void {
  if (!input || typeof input !== "object") {
    throw new AppError(400, "VALIDATION_ERROR", "Assessment input is required.");
  }
  if (!genderEnum.safeParse(input.gender).success) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid gender value.");
  }
  if (!goalEnum.safeParse(input.goal).success) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid goal value.");
  }
  if (!activityLevelEnum.safeParse(input.activityLevel).success) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid activityLevel value.");
  }
  if (
    input.dietPreference !== undefined &&
    !dietPreferenceEnum.safeParse(input.dietPreference).success
  ) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid dietPreference value.");
  }

  assertFiniteInRange(input.age, 16, 100, "age", true);
  assertFiniteInRange(input.heightCm, 100, 250, "heightCm");
  assertFiniteInRange(input.weightKg, 30, 300, "weightKg");
  assertFiniteInRange(input.targetWeightKg, 30, 300, "targetWeightKg");

  const heightM = input.heightCm / 100;
  const targetBmi = round1(input.targetWeightKg / (heightM * heightM));
  const deltaKg = input.targetWeightKg - input.weightKg;
  const absDeltaKg = Math.abs(deltaKg);

  if (targetBmi < MIN_SAFE_TARGET_BMI) {
    throw new AppError(
      422,
      "UNREALISTIC_GOAL",
      `Target weight results in an unsafe BMI (${targetBmi} < ${MIN_SAFE_TARGET_BMI}). Please choose a healthier target weight.`,
      { targetBmi, minSafeTargetBmi: MIN_SAFE_TARGET_BMI }
    );
  }

  if (targetBmi > MAX_SAFE_TARGET_BMI) {
    throw new AppError(
      422,
      "UNREALISTIC_GOAL",
      `Target weight results in an unsafe BMI (${targetBmi} > ${MAX_SAFE_TARGET_BMI}). Please choose a healthier target weight.`,
      { targetBmi, maxSafeTargetBmi: MAX_SAFE_TARGET_BMI }
    );
  }

  if (input.goal === "lose_weight") {
    if (deltaKg >= 0) {
      throw new AppError(
        422,
        "UNREALISTIC_GOAL",
        "For a weight-loss goal, targetWeightKg must be lower than current weightKg.",
        { weightKg: input.weightKg, targetWeightKg: input.targetWeightKg }
      );
    }
    if (absDeltaKg < MIN_MEANINGFUL_DELTA_KG) {
      throw new AppError(
        422,
        "UNREALISTIC_GOAL",
        `Weight-loss difference must be at least ${MIN_MEANINGFUL_DELTA_KG} kg, or choose "maintain" as your goal.`
      );
    }
    if (absDeltaKg / input.weightKg > MAX_SAFE_CHANGE_RATIO) {
      throw new AppError(
        422,
        "UNREALISTIC_GOAL",
        "Single-stage weight-loss target exceeds 45% of current body weight. Please set an achievable milestone first."
      );
    }
  } else if (input.goal === "gain_muscle") {
    if (deltaKg <= 0) {
      throw new AppError(
        422,
        "UNREALISTIC_GOAL",
        "For a muscle-gain goal, targetWeightKg must be higher than current weightKg.",
        { weightKg: input.weightKg, targetWeightKg: input.targetWeightKg }
      );
    }
    if (absDeltaKg < MIN_MEANINGFUL_DELTA_KG) {
      throw new AppError(
        422,
        "UNREALISTIC_GOAL",
        `Weight-gain difference must be at least ${MIN_MEANINGFUL_DELTA_KG} kg, or choose "maintain" as your goal.`
      );
    }
    if (absDeltaKg / input.weightKg > MAX_SAFE_CHANGE_RATIO) {
      throw new AppError(
        422,
        "UNREALISTIC_GOAL",
        "Single-stage weight-gain target exceeds 45% of current body weight. Please set an achievable milestone first."
      );
    }
  } else if (input.goal === "maintain") {
    if (absDeltaKg > MAX_MAINTAIN_DELTA_KG) {
      throw new AppError(
        422,
        "UNREALISTIC_GOAL",
        `For a maintenance goal, targetWeightKg must be within ±${MAX_MAINTAIN_DELTA_KG} kg of current weightKg.`,
        { weightKg: input.weightKg, targetWeightKg: input.targetWeightKg }
      );
    }
  }
}

function calculateMacros(
  dailyCalorieTarget: number,
  goal: Goal,
  dietPreference: DietPreference = "standard"
): MacrosBreakdown {
  let proteinRatio = 0.3;
  let fatRatio = 0.25;
  let carbsRatio = 0.45;

  if (goal === "lose_weight") {
    proteinRatio = 0.33;
    fatRatio = 0.27;
    carbsRatio = 0.4;
  } else if (goal === "gain_muscle") {
    proteinRatio = 0.3;
    fatRatio = 0.22;
    carbsRatio = 0.48;
  }

  if (dietPreference === "high_protein") {
    proteinRatio = 0.38;
    fatRatio = 0.25;
    carbsRatio = 0.37;
  } else if (dietPreference === "low_carb") {
    proteinRatio = 0.35;
    fatRatio = 0.4;
    carbsRatio = 0.25;
  } else if (dietPreference === "vegetarian") {
    proteinRatio = 0.26;
    fatRatio = 0.27;
    carbsRatio = 0.47;
  }

  return {
    proteinGrams: Math.round((dailyCalorieTarget * proteinRatio) / 4),
    carbsGrams: Math.round((dailyCalorieTarget * carbsRatio) / 4),
    fatGrams: Math.round((dailyCalorieTarget * fatRatio) / 9),
  };
}

function buildProjectionCurve(
  startWeightKg: number,
  targetWeightKg: number,
  estimatedWeeks: number,
  referenceDate: Date
): ProjectionPoint[] {
  const totalDelta = targetWeightKg - startWeightKg;
  const maxPoints = 26;
  const stepSize =
    estimatedWeeks <= maxPoints ? 1 : Math.ceil(estimatedWeeks / maxPoints);

  const weeksToInclude = new Set<number>([0, estimatedWeeks]);
  for (let w = stepSize; w < estimatedWeeks; w += stepSize) {
    weeksToInclude.add(w);
  }
  const sortedWeeks = Array.from(weeksToInclude).sort((a, b) => a - b);

  return sortedWeeks.map((week) => {
    // Slightly ease-out curve to mirror realistic metabolic adaptation
    const linearProgress = estimatedWeeks === 0 ? 1 : week / estimatedWeeks;
    const easedProgress =
      week === 0
        ? 0
        : week === estimatedWeeks
          ? 1
          : 1 - Math.pow(1 - linearProgress, 1.12);

    const expectedWeightKg = round1(
      startWeightKg + totalDelta * easedProgress
    );

    const point: ProjectionPoint = {
      week,
      date: formatUtcDate(addDaysUtc(referenceDate, week * 7)),
      expectedWeightKg,
    };

    if (week === 0) {
      point.milestone = "Starting Baseline";
    } else if (week === estimatedWeeks) {
      point.milestone = "Target Goal Reached";
    } else if (
      estimatedWeeks >= 4 &&
      Math.abs(week - Math.round(estimatedWeeks / 2)) <= Math.floor(stepSize / 2)
    ) {
      point.milestone = "Midpoint Check-in";
    }

    return point;
  });
}

function buildWeeklyPlan(
  input: AssessmentInput,
  bmiCategory: BmiCategory
): WeeklyPlan {
  const workoutsMap: Record<ActivityLevel, number> = {
    sedentary: 3,
    light: 3,
    moderate: 4,
    active: 5,
    very_active: 5,
  };

  const focusMap: Record<Goal, string> = {
    lose_weight: "Sustainable Fat Loss & Core Conditioning",
    maintain: "Metabolic Stability, Mobility & Lean Toning",
    gain_muscle: "Progressive Resistance & Lean Mass Building",
  };

  const sessionMinutes =
    input.activityLevel === "sedentary" || input.activityLevel === "light"
      ? 20
      : 35;

  const hydrationLiters = round1(
    Math.min(4.0, Math.max(1.8, input.weightKg * 0.033))
  );

  const recommendations: string[] = [
    `Aim for ${workoutsMap[input.activityLevel]} guided sessions/week (${sessionMinutes} min each) to match your current activity baseline.`,
    `Maintain daily hydration around ${hydrationLiters}L and prioritize 7–8 hours of sleep for hormonal recovery.`,
  ];

  if (input.goal === "lose_weight") {
    recommendations.push(
      "Keep a consistent daily calorie deficit without skipping protein at breakfast to preserve lean muscle."
    );
  } else if (input.goal === "gain_muscle") {
    recommendations.push(
      "Pair progressive resistance sessions with post-workout protein and complex carbohydrates."
    );
  } else {
    recommendations.push(
      "Track weekly weight trends rather than daily fluctuations to keep energy balance effortless."
    );
  }

  if (bmiCategory === BmiCategory.OVERWEIGHT || bmiCategory === BmiCategory.OBESE) {
    recommendations.push(
      "Favor low-impact joint-friendly conditioning (Pilates, brisk walking, resistance bands) during the first 4 weeks."
    );
  }

  return {
    focus: focusMap[input.goal],
    workoutsPerWeek: workoutsMap[input.activityLevel],
    sessionMinutes,
    hydrationLiters,
    recommendations,
  };
}

function buildSummaryText(
  bmi: number,
  bmiCategory: BmiCategory,
  goal: Goal,
  estimatedWeeks: number
): string {
  const categoryLabel: Record<BmiCategory, string> = {
    UNDERWEIGHT: "underweight",
    NORMAL: "healthy normal",
    OVERWEIGHT: "overweight",
    OBESE: "obese",
  };

  const goalLabel: Record<Goal, string> = {
    lose_weight: "sustainable fat loss",
    maintain: "body recomposition and weight maintenance",
    gain_muscle: "lean muscle gain",
  };

  const horizon =
    estimatedWeeks <= 4
      ? "around 4 weeks"
      : `${Math.max(4, estimatedWeeks - 1)}–${estimatedWeeks + 2} weeks`;

  return `Your current BMI is ${bmi.toFixed(1)} (${categoryLabel[bmiCategory]} range). Based on your metabolic profile, your ${goalLabel[goal]} plan is structured over ${horizon} with safety-guarded nutrition targets.`;
}

/**
 * Deterministic health assessment engine.
 * Injects `referenceDate` explicitly so date projections remain 100% reproducible in tests.
 */
export function calculateHealthAssessment(
  input: AssessmentInput,
  referenceDate: Date
): AssessmentCalculation {
  if (!(referenceDate instanceof Date) || Number.isNaN(referenceDate.getTime())) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "referenceDate must be a valid Date instance."
    );
  }

  validateAssessmentInput(input);

  const heightM = input.heightCm / 100;
  const bmi = round1(input.weightKg / (heightM * heightM));
  const bmiCategory = classifyBmi(bmi);

  // Mifflin-St Jeor BMR formula
  const genderOffset =
    input.gender === "male" ? 5 : input.gender === "female" ? -161 : -78;
  const rawBmr =
    10 * input.weightKg + 6.25 * input.heightCm - 5 * input.age + genderOffset;
  const bmr = Math.round(rawBmr);
  const tdee = Math.round(rawBmr * ACTIVITY_MULTIPLIERS[input.activityLevel]);

  const minFloor = CALORIE_FLOOR_BY_GENDER[input.gender];
  let dailyCalorieTarget = tdee;
  let weeklyRateKg = 0;

  if (input.goal === "lose_weight") {
    dailyCalorieTarget = Math.max(minFloor, tdee - 500);
    const dailyDeficit = Math.max(0, tdee - dailyCalorieTarget);
    const rawWeeklyLoss = (dailyDeficit * 7) / KCAL_PER_KG;
    const safeWeeklyLoss = Math.min(1.0, Math.max(0.25, rawWeeklyLoss));
    weeklyRateKg = -round2(safeWeeklyLoss);
  } else if (input.goal === "gain_muscle") {
    dailyCalorieTarget = tdee + 300;
    const rawWeeklyGain = (300 * 7) / KCAL_PER_KG;
    const safeWeeklyGain = Math.min(0.5, Math.max(0.2, rawWeeklyGain));
    weeklyRateKg = round2(safeWeeklyGain);
  } else {
    dailyCalorieTarget = Math.max(minFloor, tdee);
    weeklyRateKg = 0;
  }

  const absDeltaKg = Math.abs(input.targetWeightKg - input.weightKg);
  const estimatedWeeks =
    input.goal === "maintain"
      ? Math.max(4, Math.ceil(absDeltaKg / 0.25))
      : Math.max(1, Math.ceil(absDeltaKg / Math.abs(weeklyRateKg)));

  const projectedGoalDate = addDaysUtc(referenceDate, estimatedWeeks * 7);
  const projectedGoalDateIso = formatUtcDate(projectedGoalDate);
  const macros = calculateMacros(
    dailyCalorieTarget,
    input.goal,
    input.dietPreference
  );
  const projectionCurve = buildProjectionCurve(
    input.weightKg,
    input.targetWeightKg,
    estimatedWeeks,
    referenceDate
  );
  const weeklyPlan = buildWeeklyPlan(input, bmiCategory);
  const summaryText = buildSummaryText(bmi, bmiCategory, input.goal, estimatedWeeks);

  return {
    algorithmVersion: ALGORITHM_VERSION,
    bmi,
    bmiCategory,
    bmr,
    tdee,
    dailyCalorieTarget,
    macros,
    weeklyRateKg,
    estimatedWeeks,
    projectedGoalDate,
    projectedGoalDateIso,
    projectionCurve,
    weeklyPlan,
    summaryText,
  };
}
