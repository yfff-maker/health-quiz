import { z } from "zod";
import { AppError } from "@/server/errors/app-error";

export const QUIZ_STEPS = [
  { key: "gender", order: 0, required: true, label: "Gender" },
  { key: "goal", order: 1, required: true, label: "Main Goal" },
  { key: "body_metrics", order: 2, required: true, label: "Body Metrics" },
  { key: "target_weight", order: 3, required: true, label: "Target Weight" },
  { key: "activity_level", order: 4, required: true, label: "Activity Level" },
  { key: "preferences", order: 5, required: false, label: "Preferences" },
] as const;

export type StepKey = (typeof QUIZ_STEPS)[number]["key"];

export const REQUIRED_STEP_KEYS: readonly StepKey[] = QUIZ_STEPS.filter(
  (s) => s.required
).map((s) => s.key);

export const STEP_META_BY_KEY: Record<
  StepKey,
  (typeof QUIZ_STEPS)[number]
> = Object.fromEntries(QUIZ_STEPS.map((s) => [s.key, s])) as Record<
  StepKey,
  (typeof QUIZ_STEPS)[number]
>;

export const sessionIdSchema = z
  .string({ required_error: "sessionId is required" })
  .uuid("sessionId must be a valid UUID");

export const stepKeySchema = z.enum([
  "gender",
  "goal",
  "body_metrics",
  "target_weight",
  "activity_level",
  "preferences",
]);

export const genderEnum = z.enum(["female", "male", "other"]);
export type Gender = z.infer<typeof genderEnum>;

export const goalEnum = z.enum(["lose_weight", "maintain", "gain_muscle"]);
export type Goal = z.infer<typeof goalEnum>;

export const activityLevelEnum = z.enum([
  "sedentary",
  "light",
  "moderate",
  "active",
  "very_active",
]);
export type ActivityLevel = z.infer<typeof activityLevelEnum>;

export const dietPreferenceEnum = z.enum([
  "standard",
  "high_protein",
  "vegetarian",
  "low_carb",
]);
export type DietPreference = z.infer<typeof dietPreferenceEnum>;

export const planCodeEnum = z.enum([
  "weekly_trial",
  "monthly_pro",
  "quarterly_pro",
]);
export type PlanCode = z.infer<typeof planCodeEnum>;

const strictNumber = (label: string) =>
  z
    .number({
      required_error: `${label} is required`,
      invalid_type_error: `${label} must be a valid finite number`,
    })
    .finite(`${label} must be a finite number`);

export const genderStepSchema = z
  .object({
    gender: genderEnum,
  })
  .strict();

export const goalStepSchema = z
  .object({
    goal: goalEnum,
  })
  .strict();

export const bodyMetricsStepSchema = z
  .object({
    age: strictNumber("age")
      .int("age must be an integer")
      .min(16, "age must be between 16 and 100")
      .max(100, "age must be between 16 and 100"),
    heightCm: strictNumber("heightCm")
      .min(100, "heightCm must be between 100 and 250")
      .max(250, "heightCm must be between 100 and 250"),
    weightKg: strictNumber("weightKg")
      .min(30, "weightKg must be between 30 and 300")
      .max(300, "weightKg must be between 30 and 300"),
  })
  .strict();

export const targetWeightStepSchema = z
  .object({
    targetWeightKg: strictNumber("targetWeightKg")
      .min(30, "targetWeightKg must be between 30 and 300")
      .max(300, "targetWeightKg must be between 30 and 300"),
  })
  .strict();

export const activityLevelStepSchema = z
  .object({
    activityLevel: activityLevelEnum,
  })
  .strict();

export const preferencesStepSchema = z
  .object({
    targetZones: z
      .array(z.string().trim().min(1).max(40))
      .max(8)
      .optional(),
    dietPreference: dietPreferenceEnum.optional(),
    motivation: z.string().trim().min(1).max(160).optional(),
  })
  .strict();

export const STEP_PAYLOAD_SCHEMAS = {
  gender: genderStepSchema,
  goal: goalStepSchema,
  body_metrics: bodyMetricsStepSchema,
  target_weight: targetWeightStepSchema,
  activity_level: activityLevelStepSchema,
  preferences: preferencesStepSchema,
} as const;

export type StepPayloadMap = {
  gender: z.infer<typeof genderStepSchema>;
  goal: z.infer<typeof goalStepSchema>;
  body_metrics: z.infer<typeof bodyMetricsStepSchema>;
  target_weight: z.infer<typeof targetWeightStepSchema>;
  activity_level: z.infer<typeof activityLevelStepSchema>;
  preferences: z.infer<typeof preferencesStepSchema>;
};

export const createSessionRequestSchema = z
  .object({
    flowVersion: z
      .string()
      .trim()
      .min(1)
      .max(32)
      .regex(/^[a-zA-Z0-9._-]+$/, "flowVersion contains invalid characters")
      .optional(),
  })
  .strict();

export const payRequestSchema = z
  .object({
    sessionId: sessionIdSchema,
    planCode: planCodeEnum.default("monthly_pro"),
    idempotencyKey: z
      .string()
      .trim()
      .min(1, "idempotencyKey cannot be empty")
      .max(128, "idempotencyKey must be at most 128 characters")
      .regex(/^[a-zA-Z0-9:._-]+$/, "idempotencyKey contains invalid characters")
      .optional(),
  })
  .strict();

export type PayRequestInput = z.infer<typeof payRequestSchema>;

export const PLAN_CATALOG: Record<
  PlanCode,
  { name: string; amountCents: number; currency: string; durationDays: number }
> = {
  weekly_trial: {
    name: "7-Day Kickstart Trial",
    amountCents: 699,
    currency: "USD",
    durationDays: 7,
  },
  monthly_pro: {
    name: "4-Week Personalized Plan",
    amountCents: 1999,
    currency: "USD",
    durationDays: 30,
  },
  quarterly_pro: {
    name: "12-Week Transformation Plan",
    amountCents: 3999,
    currency: "USD",
    durationDays: 90,
  },
};

export function parseSessionId(raw: unknown): string {
  const parsed = sessionIdSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError(
      400,
      "INVALID_SESSION_ID",
      "Invalid sessionId format. Expected a valid UUID.",
      parsed.error.flatten()
    );
  }
  return parsed.data;
}

export function parseStepKey(raw: unknown): StepKey {
  const parsed = stepKeySchema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError(
      400,
      "INVALID_STEP_KEY",
      `Unsupported stepKey. Allowed values: ${QUIZ_STEPS.map((s) => s.key).join(", ")}.`,
      parsed.error.flatten()
    );
  }
  return parsed.data;
}

export function parseStepPayload<K extends StepKey>(
  stepKey: K,
  payload: unknown
): StepPayloadMap[K] {
  const schema = STEP_PAYLOAD_SCHEMAS[stepKey];
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      `Invalid payload for step "${stepKey}".`,
      parsed.error.flatten()
    );
  }
  return parsed.data as StepPayloadMap[K];
}
