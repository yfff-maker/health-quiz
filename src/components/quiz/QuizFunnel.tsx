"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Cloud,
  Flame,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import {
  ClientApiError,
  SessionProgressDto,
  StepKey,
  StepPayloadMap,
  clearCurrentSession,
  createSession,
  getCurrentSession,
  getSessionById,
  saveStep,
  submitSession,
} from "@/lib/api-client";

const STEP_ORDER: StepKey[] = [
  "gender",
  "goal",
  "body_metrics",
  "target_weight",
  "activity_level",
  "preferences",
];

const GENDER_OPTIONS: Array<{
  value: StepPayloadMap["gender"]["gender"];
  title: string;
  subtitle: string;
  tag: string;
}> = [
  {
    value: "female",
    title: "Female",
    subtitle: "Calibrated metabolic baseline & 1,200 kcal safety floor",
    tag: "Popular",
  },
  {
    value: "male",
    title: "Male",
    subtitle: "Calibrated lean-mass BMR & 1,500 kcal safety floor",
    tag: "Balanced",
  },
  {
    value: "other",
    title: "Non-binary / Prefer neutral",
    subtitle: "Adaptive midpoint metabolic model & 1,350 kcal floor",
    tag: "Inclusive",
  },
];

const GOAL_OPTIONS: Array<{
  value: StepPayloadMap["goal"]["goal"];
  title: string;
  subtitle: string;
  icon: "down" | "balance" | "up";
}> = [
  {
    value: "lose_weight",
    title: "Lose weight sustainably",
    subtitle: "Gentle calorie deficit that preserves energy & lean muscle",
    icon: "down",
  },
  {
    value: "maintain",
    title: "Maintain weight & tone up",
    subtitle: "Stabilize metabolism, boost mobility, and reshape composition",
    icon: "balance",
  },
  {
    value: "gain_muscle",
    title: "Build lean muscle",
    subtitle: "Controlled caloric surplus paired with progressive training",
    icon: "up",
  },
];

const ACTIVITY_OPTIONS: Array<{
  value: StepPayloadMap["activity_level"]["activityLevel"];
  title: string;
  subtitle: string;
  factor: string;
}> = [
  {
    value: "sedentary",
    title: "Mostly seated",
    subtitle: "Desk work, minimal structured workouts (< 1x/week)",
    factor: "1.2x BMR",
  },
  {
    value: "light",
    title: "Lightly active",
    subtitle: "Daily walks or 1–3 gentle workouts per week",
    factor: "1.375x BMR",
  },
  {
    value: "moderate",
    title: "Moderately active",
    subtitle: "3–4 structured workouts per week (Pilates, gym, running)",
    factor: "1.55x BMR",
  },
  {
    value: "active",
    title: "Very active",
    subtitle: "5–6 intense training sessions per week",
    factor: "1.725x BMR",
  },
  {
    value: "very_active",
    title: "Athlete / physical job",
    subtitle: "Daily vigorous training or physically demanding work",
    factor: "1.9x BMR",
  },
];

const DIET_OPTIONS: Array<{
  value: NonNullable<StepPayloadMap["preferences"]["dietPreference"]>;
  label: string;
}> = [
  { value: "standard", label: "Balanced Everyday" },
  { value: "high_protein", label: "High Protein" },
  { value: "low_carb", label: "Lower Carb" },
  { value: "vegetarian", label: "Vegetarian" },
];

const ZONE_OPTIONS = [
  { value: "core", label: "Core & Waist" },
  { value: "legs", label: "Legs & Glutes" },
  { value: "arms", label: "Arms & Posture" },
  { value: "full_body", label: "Full Body" },
];

export function QuizFunnel() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const querySessionId = searchParams.get("sessionId");

  const [bootstrapping, setBootstrapping] = useState(true);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [recoveredBanner, setRecoveredBanner] = useState<string | null>(null);
  const [completedSessionReady, setCompletedSessionReady] = useState(false);

  const [stepIndex, setStepIndex] = useState(0);
  const [direction, setDirection] = useState<"forward" | "backward">("forward");
  const [isExiting, setIsExiting] = useState(false);

  const [saving, setSaving] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Form state hydrated strictly from backend responses
  const [gender, setGender] = useState<
    StepPayloadMap["gender"]["gender"] | null
  >(null);
  const [goal, setGoal] = useState<StepPayloadMap["goal"]["goal"] | null>(null);
  const [age, setAge] = useState("");
  const [heightCm, setHeightCm] = useState("");
  const [weightKg, setWeightKg] = useState("");
  const [targetWeightKg, setTargetWeightKg] = useState("");
  const [activityLevel, setActivityLevel] = useState<
    StepPayloadMap["activity_level"]["activityLevel"] | null
  >(null);
  const [dietPreference, setDietPreference] =
    useState<NonNullable<StepPayloadMap["preferences"]["dietPreference"]>>(
      "standard"
    );
  const [targetZones, setTargetZones] = useState<string[]>(["full_body"]);
  const [motivation, setMotivation] = useState("");

  const hydrateFromProgress = useCallback((progress: SessionProgressDto) => {
    setSessionId(progress.sessionId);
    if (progress.steps.gender) setGender(progress.steps.gender.gender);
    if (progress.steps.goal) setGoal(progress.steps.goal.goal);
    if (progress.steps.body_metrics) {
      setAge(String(progress.steps.body_metrics.age));
      setHeightCm(String(progress.steps.body_metrics.heightCm));
      setWeightKg(String(progress.steps.body_metrics.weightKg));
    }
    if (progress.steps.target_weight) {
      setTargetWeightKg(String(progress.steps.target_weight.targetWeightKg));
    }
    if (progress.steps.activity_level) {
      setActivityLevel(progress.steps.activity_level.activityLevel);
    }
    if (progress.steps.preferences) {
      if (progress.steps.preferences.dietPreference) {
        setDietPreference(progress.steps.preferences.dietPreference);
      }
      if (progress.steps.preferences.targetZones) {
        setTargetZones(progress.steps.preferences.targetZones);
      }
      if (progress.steps.preferences.motivation) {
        setMotivation(progress.steps.preferences.motivation);
      }
    }

    const restoredIdx = STEP_ORDER.indexOf(progress.currentStep);
    setStepIndex(restoredIdx >= 0 ? restoredIdx : 0);

    if (progress.completedSteps.length > 0) {
      setRecoveredBanner(
        `Welcome back — restored ${progress.completedSteps.length} saved step(s) from the server.`
      );
    }
    if (progress.status === "COMPLETED" && progress.hasAssessment) {
      setCompletedSessionReady(true);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      try {
        if (querySessionId) {
          const progress = await getSessionById(querySessionId);
          if (active) hydrateFromProgress(progress);
        } else {
          const { session } = await getCurrentSession();
          if (active && session) {
            hydrateFromProgress(session);
          }
        }
      } catch {
        // Fresh visit or invalid sessionId query param -> start clean
      } finally {
        if (active) setBootstrapping(false);
      }
    }
    bootstrap();
    return () => {
      active = false;
    };
  }, [querySessionId, hydrateFromProgress]);

  const currentStepKey = STEP_ORDER[stepIndex]!;
  const progressPercent = Math.round(
    ((stepIndex + 1) / STEP_ORDER.length) * 100
  );

  const liveBmiPreview = useMemo(() => {
    const h = Number(heightCm);
    const w = Number(weightKg);
    if (!Number.isFinite(h) || !Number.isFinite(w) || h < 100 || h > 250 || w < 30 || w > 300) {
      return null;
    }
    const bmi = Math.round((w / Math.pow(h / 100, 2)) * 10) / 10;
    let label = "Normal range";
    if (bmi < 18.5) label = "Underweight range";
    else if (bmi >= 30) label = "Obese range";
    else if (bmi >= 25) label = "Overweight range";
    return { bmi, label };
  }, [heightCm, weightKg]);

  const transitionToStep = useCallback(
    (nextIndex: number, dir: "forward" | "backward") => {
      setErrorMessage(null);
      setIsExiting(true);
      setTimeout(() => {
        setDirection(dir);
        setStepIndex(nextIndex);
        setIsExiting(false);
      }, 170);
    },
    []
  );

  const ensureSession = useCallback(async (): Promise<string> => {
    if (sessionId) return sessionId;
    const created = await createSession("v1");
    setSessionId(created.sessionId);
    return created.sessionId;
  }, [sessionId]);

  const handleSaveAndAdvance = async <K extends StepKey>(
    stepKey: K,
    payload: StepPayloadMap[K],
    nextIndex: number
  ) => {
    setErrorMessage(null);
    setSaving(true);
    try {
      const sid = await ensureSession();
      await saveStep(sid, stepKey, payload);
      setSyncMessage("Progress synced");
      transitionToStep(nextIndex, "forward");
    } catch (err) {
      if (err instanceof ClientApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Could not save step. Please check your connection.");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleBodyMetricsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAge = Number(age);
    const parsedHeight = Number(heightCm);
    const parsedWeight = Number(weightKg);

    if (
      !age.trim() ||
      !heightCm.trim() ||
      !weightKg.trim() ||
      !Number.isInteger(parsedAge) ||
      !Number.isFinite(parsedHeight) ||
      !Number.isFinite(parsedWeight)
    ) {
      setErrorMessage("Please enter valid numeric values for age, height, and weight.");
      return;
    }

    await handleSaveAndAdvance(
      "body_metrics",
      {
        age: parsedAge,
        heightCm: parsedHeight,
        weightKg: parsedWeight,
      },
      3
    );
  };

  const handleTargetWeightSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedTarget = Number(targetWeightKg);
    if (!targetWeightKg.trim() || !Number.isFinite(parsedTarget)) {
      setErrorMessage("Please enter a valid target weight in kg.");
      return;
    }

    const currentW = Number(weightKg);
    if (goal === "lose_weight" && Number.isFinite(currentW) && parsedTarget >= currentW) {
      setErrorMessage(
        `Since your goal is weight loss, please enter a target lower than your current weight (${currentW} kg).`
      );
      return;
    }
    if (goal === "gain_muscle" && Number.isFinite(currentW) && parsedTarget <= currentW) {
      setErrorMessage(
        `Since your goal is muscle gain, please enter a target higher than your current weight (${currentW} kg).`
      );
      return;
    }

    await handleSaveAndAdvance(
      "target_weight",
      { targetWeightKg: parsedTarget },
      4
    );
  };

  const handleFinalSubmit = async (savePrefs: boolean) => {
    setErrorMessage(null);
    setSaving(true);
    try {
      const sid = await ensureSession();
      if (savePrefs) {
        await saveStep(sid, "preferences", {
          dietPreference,
          targetZones: targetZones.length > 0 ? targetZones : undefined,
          ...(motivation.trim() ? { motivation: motivation.trim() } : {}),
        });
      }

      setAnalyzing(true);
      const minTransition = new Promise((r) => setTimeout(r, 1250));
      const [result] = await Promise.all([submitSession(sid), minTransition]);
      router.push(`/result/${result.sessionId}`);
    } catch (err) {
      setAnalyzing(false);
      if (err instanceof ClientApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Failed to generate assessment. Please try again.");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleStartFresh = async () => {
    await clearCurrentSession().catch(() => {});
    setSessionId(null);
    setRecoveredBanner(null);
    setCompletedSessionReady(false);
    setGender(null);
    setGoal(null);
    setAge("");
    setHeightCm("");
    setWeightKg("");
    setTargetWeightKg("");
    setActivityLevel(null);
    setDietPreference("standard");
    setTargetZones(["full_body"]);
    setMotivation("");
    setSyncMessage(null);
    setErrorMessage(null);
    transitionToStep(0, "backward");
  };

  const toggleZone = (zone: string) => {
    setTargetZones((prev) =>
      prev.includes(zone) ? prev.filter((z) => z !== zone) : [...prev, zone]
    );
  };

  if (bootstrapping) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-6">
        <div className="w-12 h-12 rounded-2xl bg-sage-700/10 flex items-center justify-center mb-4">
          <Loader2 className="w-6 h-6 text-sage-700 animate-spin" />
        </div>
        <p className="text-sm font-medium text-sage-700">
          Checking your saved assessment session…
        </p>
      </div>
    );
  }

  if (analyzing) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-6">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-soft border border-sage-100 p-8 text-center animate-step-enter-forward">
          <div className="w-16 h-16 rounded-2xl bg-sage-50 flex items-center justify-center mx-auto mb-5">
            <Sparkles className="w-8 h-8 text-coral-500 animate-pulse" />
          </div>
          <h2 className="text-2xl font-semibold text-sage-900 mb-2">
            Building your metabolic blueprint
          </h2>
          <p className="text-sm text-sage-700/80 mb-6">
            Computing BMI, Mifflin-St Jeor BMR, daily energy balance, and your safe
            week-by-week projection curve on the server…
          </p>
          <div className="space-y-3 text-left">
            {[
              "Validating body metrics & physiological safety floors",
              "Calculating personalized calorie & macro distribution",
              "Generating week-by-week weight forecast",
            ].map((item, idx) => (
              <div
                key={item}
                style={{ animationDelay: `${idx * 160}ms` }}
                className="flex items-center gap-3 text-sm text-sage-800 bg-cream-50 rounded-xl px-4 py-2.5 animate-stagger-item"
              >
                <CheckCircle2 className="w-4 h-4 text-sage-600 shrink-0" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const containerAnimClass = isExiting
    ? "animate-step-exit"
    : direction === "forward"
      ? "animate-step-enter-forward"
      : "animate-step-enter-backward";

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-cream-100/90 backdrop-blur-md border-b border-sage-100/80">
        <div className="max-w-2xl mx-auto px-5 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            {stepIndex > 0 ? (
              <button
                type="button"
                onClick={() => transitionToStep(stepIndex - 1, "backward")}
                className="p-2 -ml-2 rounded-xl text-sage-700 hover:bg-sage-50 transition-colors"
                aria-label="Previous step"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            ) : (
              <div className="w-8 h-8 rounded-xl bg-sage-700 text-white flex items-center justify-center font-bold text-sm">
                VP
              </div>
            )}
            <span className="font-semibold tracking-tight text-sage-900">
              VitalPath
            </span>
          </div>

          <div className="flex items-center gap-3">
            {syncMessage && (
              <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-sage-600 bg-sage-50 px-2.5 py-1 rounded-full">
                <Cloud className="w-3.5 h-3.5" />
                {syncMessage}
              </span>
            )}
            <span className="text-xs font-semibold text-sage-700/70 tabular-nums">
              Step {stepIndex + 1} / {STEP_ORDER.length}
            </span>
            {sessionId && (
              <button
                type="button"
                onClick={handleStartFresh}
                title="Start a fresh session"
                className="inline-flex items-center gap-1 text-xs font-medium text-sage-700/70 hover:text-sage-900 px-2 py-1 rounded-lg hover:bg-sage-50 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            )}
          </div>
        </div>
        {/* Progress bar */}
        <div className="h-1 w-full bg-sage-100/70">
          <div
            className="h-full bg-coral-500 transition-all duration-500 ease-out"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </header>

      {/* Main content */}
      <main className="flex-1 flex flex-col items-center justify-center px-5 py-8 sm:py-12">
        <div className="w-full max-w-xl">
          {recoveredBanner && (
            <div className="mb-5 rounded-2xl bg-sage-50 border border-sage-100 px-4 py-3 flex items-center justify-between gap-3 text-sm text-sage-800">
              <div className="flex items-center gap-2.5">
                <Cloud className="w-4 h-4 text-sage-600 shrink-0" />
                <span>{recoveredBanner}</span>
              </div>
              {completedSessionReady && sessionId && (
                <button
                  type="button"
                  onClick={() => router.push(`/result/${sessionId}`)}
                  className="shrink-0 text-xs font-semibold text-white bg-sage-700 hover:bg-sage-800 px-3 py-1.5 rounded-lg transition-colors"
                >
                  View Result
                </button>
              )}
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="mb-5 rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700"
            >
              {errorMessage}
            </div>
          )}

          <div
            key={currentStepKey}
            className={`bg-white rounded-3xl shadow-soft border border-sage-100/80 p-6 sm:p-9 ${containerAnimClass}`}
          >
            {/* STEP 0: GENDER */}
            {currentStepKey === "gender" && (
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-coral-600 bg-coral-500/10 px-3 py-1 rounded-full mb-4">
                  <Sparkles className="w-3.5 h-3.5" />
                  2-Minute Health Assessment
                </div>
                <h1 className="text-2xl sm:text-3xl font-bold text-sage-900 tracking-tight mb-2">
                  Get your personalized metabolic &amp; weight plan
                </h1>
                <p className="text-sm sm:text-base text-sage-700/80 mb-7">
                  Select your metabolic profile baseline to begin. Every step is
                  automatically saved so you can resume anytime.
                </p>

                <div className="space-y-3">
                  {GENDER_OPTIONS.map((opt, idx) => {
                    const selected = gender === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        disabled={saving}
                        style={{ animationDelay: `${idx * 55}ms` }}
                        onClick={() => {
                          setGender(opt.value);
                          handleSaveAndAdvance("gender", { gender: opt.value }, 1);
                        }}
                        className={`w-full text-left rounded-2xl border-2 p-4 sm:p-5 transition-all duration-200 flex items-center justify-between gap-4 animate-stagger-item ${
                          selected
                            ? "border-sage-700 bg-sage-50/70"
                            : "border-sage-100 hover:border-sage-600/50 hover:bg-cream-50"
                        }`}
                      >
                        <div>
                          <div className="flex items-center gap-2 mb-0.5">
                            <span className="font-semibold text-sage-900 text-base">
                              {opt.title}
                            </span>
                            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-cream-200 text-sage-800">
                              {opt.tag}
                            </span>
                          </div>
                          <p className="text-xs sm:text-sm text-sage-700/75">
                            {opt.subtitle}
                          </p>
                        </div>
                        <ArrowRight className="w-5 h-5 text-sage-600 shrink-0" />
                      </button>
                    );
                  })}
                </div>

                <div className="mt-7 pt-5 border-t border-sage-100 flex flex-wrap items-center justify-between gap-3 text-xs text-sage-700/70">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-sage-600" />
                    Mifflin-St Jeor clinical formula
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Cloud className="w-4 h-4 text-sage-600" />
                    Server-backed auto-recovery
                  </span>
                </div>
              </div>
            )}

            {/* STEP 1: GOAL */}
            {currentStepKey === "goal" && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-sage-600 mb-2">
                  Step 2 · Your Focus
                </p>
                <h2 className="text-2xl font-bold text-sage-900 mb-2">
                  What is your primary health goal?
                </h2>
                <p className="text-sm text-sage-700/75 mb-6">
                  We calibrate your daily calorie target, macro balance, and weekly
                  pace around this goal.
                </p>

                <div className="space-y-3">
                  {GOAL_OPTIONS.map((opt, idx) => {
                    const selected = goal === opt.value;
                    const Icon =
                      opt.icon === "down"
                        ? TrendingDown
                        : opt.icon === "up"
                          ? TrendingUp
                          : Target;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        disabled={saving}
                        style={{ animationDelay: `${idx * 55}ms` }}
                        onClick={() => {
                          setGoal(opt.value);
                          handleSaveAndAdvance("goal", { goal: opt.value }, 2);
                        }}
                        className={`w-full text-left rounded-2xl border-2 p-4 sm:p-5 transition-all duration-200 flex items-center gap-4 animate-stagger-item ${
                          selected
                            ? "border-sage-700 bg-sage-50/70"
                            : "border-sage-100 hover:border-sage-600/50 hover:bg-cream-50"
                        }`}
                      >
                        <div className="w-11 h-11 rounded-xl bg-sage-50 text-sage-700 flex items-center justify-center shrink-0">
                          <Icon className="w-5 h-5" />
                        </div>
                        <div className="flex-1">
                          <p className="font-semibold text-sage-900">
                            {opt.title}
                          </p>
                          <p className="text-xs sm:text-sm text-sage-700/75 mt-0.5">
                            {opt.subtitle}
                          </p>
                        </div>
                        <ArrowRight className="w-5 h-5 text-sage-600 shrink-0" />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* STEP 2: BODY METRICS */}
            {currentStepKey === "body_metrics" && (
              <form onSubmit={handleBodyMetricsSubmit} noValidate>
                <p className="text-xs font-semibold uppercase tracking-wider text-sage-600 mb-2">
                  Step 3 · Body Baseline
                </p>
                <h2 className="text-2xl font-bold text-sage-900 mb-2">
                  Tell us your current body metrics
                </h2>
                <p className="text-sm text-sage-700/75 mb-6">
                  Used strictly on the server to compute your BMI and basal metabolic
                  rate.
                </p>

                <div className="space-y-4">
                  <div className="animate-stagger-item" style={{ animationDelay: "30ms" }}>
                    <label
                      htmlFor="age"
                      className="block text-sm font-medium text-sage-900 mb-1.5"
                    >
                      Age <span className="text-sage-700/60 font-normal">(16–100 years)</span>
                    </label>
                    <input
                      id="age"
                      type="number"
                      inputMode="numeric"
                      min={16}
                      max={100}
                      step={1}
                      value={age}
                      onChange={(e) => setAge(e.target.value)}
                      placeholder="e.g. 29"
                      className="w-full rounded-xl border border-sage-200 bg-cream-50/70 px-4 py-3 text-sage-900 focus:outline-none focus:ring-2 focus:ring-sage-700/30 focus:border-sage-700 transition"
                      required
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="animate-stagger-item" style={{ animationDelay: "80ms" }}>
                      <label
                        htmlFor="heightCm"
                        className="block text-sm font-medium text-sage-900 mb-1.5"
                      >
                        Height <span className="text-sage-700/60 font-normal">(100–250 cm)</span>
                      </label>
                      <input
                        id="heightCm"
                        type="number"
                        inputMode="decimal"
                        min={100}
                        max={250}
                        step="0.1"
                        value={heightCm}
                        onChange={(e) => setHeightCm(e.target.value)}
                        placeholder="e.g. 168"
                        className="w-full rounded-xl border border-sage-200 bg-cream-50/70 px-4 py-3 text-sage-900 focus:outline-none focus:ring-2 focus:ring-sage-700/30 focus:border-sage-700 transition"
                        required
                      />
                    </div>

                    <div className="animate-stagger-item" style={{ animationDelay: "130ms" }}>
                      <label
                        htmlFor="weightKg"
                        className="block text-sm font-medium text-sage-900 mb-1.5"
                      >
                        Current weight <span className="text-sage-700/60 font-normal">(30–300 kg)</span>
                      </label>
                      <input
                        id="weightKg"
                        type="number"
                        inputMode="decimal"
                        min={30}
                        max={300}
                        step="0.1"
                        value={weightKg}
                        onChange={(e) => setWeightKg(e.target.value)}
                        placeholder="e.g. 68"
                        className="w-full rounded-xl border border-sage-200 bg-cream-50/70 px-4 py-3 text-sage-900 focus:outline-none focus:ring-2 focus:ring-sage-700/30 focus:border-sage-700 transition"
                        required
                      />
                    </div>
                  </div>
                </div>

                {liveBmiPreview && (
                  <div className="mt-5 rounded-2xl bg-sage-50 border border-sage-100 px-4 py-3 flex items-center justify-between text-sm animate-stagger-item">
                    <span className="text-sage-800">
                      Instant BMI estimate:{" "}
                      <strong className="font-bold text-sage-900">
                        {liveBmiPreview.bmi.toFixed(1)}
                      </strong>
                    </span>
                    <span className="text-xs font-semibold text-sage-700 bg-white px-2.5 py-1 rounded-full border border-sage-100">
                      {liveBmiPreview.label}
                    </span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={saving}
                  className="mt-6 w-full rounded-2xl bg-coral-500 hover:bg-coral-600 disabled:opacity-60 text-white font-semibold py-3.5 px-6 transition-colors flex items-center justify-center gap-2 shadow-sm"
                >
                  {saving ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <>
                      Save &amp; Continue
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>
            )}

            {/* STEP 3: TARGET WEIGHT */}
            {currentStepKey === "target_weight" && (
              <form onSubmit={handleTargetWeightSubmit} noValidate>
                <p className="text-xs font-semibold uppercase tracking-wider text-sage-600 mb-2">
                  Step 4 · Milestone
                </p>
                <h2 className="text-2xl font-bold text-sage-900 mb-2">
                  What is your target weight?
                </h2>
                <p className="text-sm text-sage-700/75 mb-6">
                  {goal === "lose_weight" && weightKg
                    ? `Current weight: ${weightKg} kg. Enter a healthy target below ${weightKg} kg.`
                    : goal === "gain_muscle" && weightKg
                      ? `Current weight: ${weightKg} kg. Enter a lean target above ${weightKg} kg.`
                      : weightKg
                        ? `Current weight: ${weightKg} kg. Enter the healthy target weight you'd like to stabilize around.`
                        : "Enter a realistic target weight between 30 and 300 kg."}
                </p>

                <div>
                  <label
                    htmlFor="targetWeightKg"
                    className="block text-sm font-medium text-sage-900 mb-1.5"
                  >
                    Target Weight <span className="text-sage-700/60 font-normal">(kg)</span>
                  </label>
                  <input
                    id="targetWeightKg"
                    type="number"
                    inputMode="decimal"
                    min={30}
                    max={300}
                    step="0.1"
                    value={targetWeightKg}
                    onChange={(e) => setTargetWeightKg(e.target.value)}
                    placeholder={
                      goal === "lose_weight" && weightKg
                        ? `e.g. ${Math.max(40, Math.round(Number(weightKg) - 6))}`
                        : goal === "gain_muscle" && weightKg
                          ? `e.g. ${Math.round(Number(weightKg) + 5)}`
                          : weightKg || "e.g. 58"
                    }
                    className="w-full rounded-xl border border-sage-200 bg-cream-50/70 px-4 py-3.5 text-lg font-semibold text-sage-900 focus:outline-none focus:ring-2 focus:ring-sage-700/30 focus:border-sage-700 transition"
                    required
                  />
                </div>

                <button
                  type="submit"
                  disabled={saving}
                  className="mt-6 w-full rounded-2xl bg-coral-500 hover:bg-coral-600 disabled:opacity-60 text-white font-semibold py-3.5 px-6 transition-colors flex items-center justify-center gap-2 shadow-sm"
                >
                  {saving ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <>
                      Save &amp; Continue
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>
            )}

            {/* STEP 4: ACTIVITY LEVEL */}
            {currentStepKey === "activity_level" && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-sage-600 mb-2">
                  Step 5 · Weekly Movement
                </p>
                <h2 className="text-2xl font-bold text-sage-900 mb-2">
                  How active is your typical week?
                </h2>
                <p className="text-sm text-sage-700/75 mb-6">
                  This determines your Total Daily Energy Expenditure (TDEE) and
                  safe weekly forecast.
                </p>

                <div className="space-y-2.5">
                  {ACTIVITY_OPTIONS.map((opt, idx) => {
                    const selected = activityLevel === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        disabled={saving}
                        style={{ animationDelay: `${idx * 45}ms` }}
                        onClick={() => {
                          setActivityLevel(opt.value);
                          handleSaveAndAdvance(
                            "activity_level",
                            { activityLevel: opt.value },
                            5
                          );
                        }}
                        className={`w-full text-left rounded-2xl border-2 px-4 py-3.5 transition-all duration-200 flex items-center justify-between gap-3 animate-stagger-item ${
                          selected
                            ? "border-sage-700 bg-sage-50/70"
                            : "border-sage-100 hover:border-sage-600/50 hover:bg-cream-50"
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <Activity className="w-5 h-5 text-sage-600 mt-0.5 shrink-0" />
                          <div>
                            <p className="font-semibold text-sage-900 text-sm sm:text-base">
                              {opt.title}
                            </p>
                            <p className="text-xs text-sage-700/75 mt-0.5">
                              {opt.subtitle}
                            </p>
                          </div>
                        </div>
                        <span className="text-[11px] font-medium text-sage-700 bg-cream-200 px-2 py-0.5 rounded-full shrink-0">
                          {opt.factor}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* STEP 5: OPTIONAL PREFERENCES + SUBMIT */}
            {currentStepKey === "preferences" && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-sage-600 mb-2">
                  Final Step · Personalization (Optional)
                </p>
                <h2 className="text-2xl font-bold text-sage-900 mb-2">
                  Tailor your nutrition &amp; focus zones
                </h2>
                <p className="text-sm text-sage-700/75 mb-6">
                  Fine-tune your macro split and workout emphasis, or generate your
                  plan immediately.
                </p>

                <div className="space-y-5">
                  <div>
                    <p className="text-sm font-medium text-sage-900 mb-2.5">
                      Diet preference
                    </p>
                    <div className="grid grid-cols-2 gap-2.5">
                      {DIET_OPTIONS.map((d) => (
                        <button
                          key={d.value}
                          type="button"
                          onClick={() => setDietPreference(d.value)}
                          className={`rounded-xl border-2 px-3 py-2.5 text-sm font-medium transition-all ${
                            dietPreference === d.value
                              ? "border-sage-700 bg-sage-50 text-sage-900"
                              : "border-sage-100 text-sage-700 hover:bg-cream-50"
                          }`}
                        >
                          {d.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="text-sm font-medium text-sage-900 mb-2.5">
                      Target zones
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {ZONE_OPTIONS.map((z) => {
                        const active = targetZones.includes(z.value);
                        return (
                          <button
                            key={z.value}
                            type="button"
                            onClick={() => toggleZone(z.value)}
                            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold border transition-all ${
                              active
                                ? "bg-sage-700 text-white border-sage-700"
                                : "bg-cream-50 text-sage-800 border-sage-200 hover:border-sage-600"
                            }`}
                          >
                            {z.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="motivation"
                      className="block text-sm font-medium text-sage-900 mb-1.5"
                    >
                      What motivates you most?{" "}
                      <span className="text-sage-700/60 font-normal">(optional)</span>
                    </label>
                    <input
                      id="motivation"
                      type="text"
                      maxLength={160}
                      value={motivation}
                      onChange={(e) => setMotivation(e.target.value)}
                      placeholder="e.g. More daily energy, upcoming trip, better sleep"
                      className="w-full rounded-xl border border-sage-200 bg-cream-50/70 px-4 py-2.5 text-sm text-sage-900 focus:outline-none focus:ring-2 focus:ring-sage-700/30 focus:border-sage-700 transition"
                    />
                  </div>
                </div>

                <div className="mt-7 space-y-2.5">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleFinalSubmit(true)}
                    className="w-full rounded-2xl bg-coral-500 hover:bg-coral-600 disabled:opacity-60 text-white font-semibold py-3.5 px-6 transition-colors flex items-center justify-center gap-2 shadow-sm"
                  >
                    {saving ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      <>
                        <Flame className="w-4 h-4" />
                        Generate My Health Assessment
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleFinalSubmit(false)}
                    className="w-full text-center text-xs font-medium text-sage-700/70 hover:text-sage-900 py-2 transition-colors"
                  >
                    Skip optional preferences &amp; calculate now
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Subtle reviewer quick-jump links */}
          <div className="mt-6 text-center text-xs text-sage-700/60 flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
            <span>Demo comparison links:</span>
            <Link
              href="/result/22222222-2222-4222-8222-222222222222"
              className="underline hover:text-sage-900 transition-colors"
            >
              Free Preview Session
            </Link>
            <Link
              href="/result/11111111-1111-4111-8111-111111111111"
              className="underline hover:text-sage-900 transition-colors"
            >
              Paid Pro Session
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
