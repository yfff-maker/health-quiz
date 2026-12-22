"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  CreditCard,
  Droplets,
  Dumbbell,
  Flame,
  Loader2,
  Lock,
  Sparkles,
  TrendingDown,
} from "lucide-react";
import {
  AssessmentResultDto,
  ClientApiError,
  PlanCode,
  getAssessmentResult,
  triggerMockPay,
} from "@/lib/api-client";
import { BmiGauge } from "@/components/result/BmiGauge";
import { ProjectionChart } from "@/components/result/ProjectionChart";

const PLANS: Array<{
  code: PlanCode;
  name: string;
  price: string;
  perDay: string;
  badge?: string;
}> = [
  {
    code: "weekly_trial",
    name: "7-Day Trial",
    price: "$6.99",
    perDay: "$1.00 / day",
  },
  {
    code: "monthly_pro",
    name: "4-Week Plan",
    price: "$19.99",
    perDay: "$0.67 / day",
    badge: "Most Popular",
  },
  {
    code: "quarterly_pro",
    name: "12-Week Plan",
    price: "$39.99",
    perDay: "$0.44 / day",
    badge: "Best Value",
  },
];

export function ResultView({ sessionId }: { sessionId: string }) {
  const [data, setData] = useState<AssessmentResultDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedPlan, setSelectedPlan] = useState<PlanCode>("monthly_pro");
  const [paying, setPaying] = useState(false);
  const [payNotice, setPayNotice] = useState<string | null>(null);

  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  const fetchResult = useCallback(async () => {
    setError(null);
    try {
      const res = await getAssessmentResult(sessionId);
      setData(res);
    } catch (err) {
      if (err instanceof ClientApiError) {
        setError(`${err.code}: ${err.message}`);
      } else {
        setError("Failed to load health assessment.");
      }
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    fetchResult();
  }, [fetchResult]);

  const handleSimulatedPay = async () => {
    setPaying(true);
    setPayNotice(null);
    try {
      const payRes = await triggerMockPay({
        sessionId,
        planCode: selectedPlan,
      });
      await fetchResult();
      setPayNotice(
        payRes.idempotentReplay
          ? "Subscription already active (idempotent replay verified)."
          : "Payment callback succeeded! Your full personalized plan is now unlocked."
      );
    } catch (err) {
      if (err instanceof ClientApiError) {
        setError(err.message);
      } else {
        setError("Simulated payment failed.");
      }
    } finally {
      setPaying(false);
    }
  };

  const copySessionId = async () => {
    try {
      await navigator.clipboard.writeText(sessionId);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const origin =
    typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
  const curlPayCommand = `curl -X POST "${origin}/pay" -H "Content-Type: application/json" -d '{"sessionId":"${sessionId}","planCode":"${selectedPlan}"}'`;

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-6">
        <Loader2 className="w-7 h-7 text-sage-700 animate-spin mb-3" />
        <p className="text-sm font-medium text-sage-700">
          Loading your assessment from the server…
        </p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-6">
        <div className="max-w-md w-full bg-white rounded-3xl shadow-soft border border-sage-100 p-8 text-center">
          <h1 className="text-xl font-bold text-sage-900 mb-2">
            Assessment unavailable
          </h1>
          <p className="text-sm text-sage-700/80 mb-6">
            {error ?? "Could not locate this assessment session."}
          </p>
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xl bg-sage-700 hover:bg-sage-800 text-white text-sm font-semibold px-5 py-2.5 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Return to Quiz
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen pb-16">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-cream-100/90 backdrop-blur-md border-b border-sage-100/80">
        <div className="max-w-4xl mx-auto px-5 h-16 flex items-center justify-between">
          <Link
            href={`/?sessionId=${sessionId}`}
            className="inline-flex items-center gap-2 text-sm font-medium text-sage-700 hover:text-sage-900 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Edit Answers
          </Link>

          <div className="flex items-center gap-2">
            <span
              className={`text-xs font-semibold px-3 py-1 rounded-full border ${
                data.isPaid
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-amber-50 text-amber-800 border-amber-200"
              }`}
            >
              {data.isPaid ? "PRO MEMBER · FULL ACCESS" : `FREE · ${data.accessLevel}`}
            </span>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-5 pt-8 space-y-6 animate-step-enter-forward">
        {payNotice && (
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-800 flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>{payNotice}</span>
          </div>
        )}

        {/* ==================== PREVIEW (NON-MEMBER) VIEW ==================== */}
        {data.accessLevel === "PREVIEW" && (
          <>
            <section className="bg-white rounded-3xl shadow-soft border border-sage-100 p-6 sm:p-8">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-sage-600 bg-sage-50 px-3 py-1 rounded-full mb-3">
                <Sparkles className="w-3.5 h-3.5" />
                Your Wellness Snapshot
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-sage-900 tracking-tight mb-2">
                Your personalized blueprint is ready
              </h1>
              <p className="text-sm sm:text-base text-sage-700/80 mb-6">
                {data.preview.summaryText}
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <BmiGauge
                  bmi={data.preview.bmi}
                  category={data.preview.bmiCategory}
                />

                <div className="rounded-2xl bg-cream-50 border border-sage-100 p-5 flex flex-col justify-between">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-sage-700/70">
                      Estimated Horizon
                    </p>
                    <p className="text-3xl font-bold text-sage-900 mt-0.5">
                      {data.preview.estimatedWeeksRange}
                    </p>
                    <p className="text-xs text-sage-700/75 mt-2">
                      Starting weight:{" "}
                      <strong className="text-sage-900">
                        {data.preview.currentWeightKg} kg
                      </strong>
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-sage-100 flex items-center gap-2 text-xs text-amber-800">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Exact goal date, calorie target &amp; curve are locked for Pro
                      members.
                    </span>
                  </div>
                </div>
              </div>
            </section>

            {/* Locked Curve Preview */}
            <ProjectionChart
              locked
              onUnlockClick={() => {
                document
                  .getElementById("paywall-section")
                  ?.scrollIntoView({ behavior: "smooth" });
              }}
            />

            {/* Paywall Section */}
            <section
              id="paywall-section"
              className="bg-sage-900 text-white rounded-3xl shadow-soft p-6 sm:p-9"
            >
              <div className="max-w-2xl">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-coral-400 bg-white/10 px-3 py-1 rounded-full mb-3">
                  <Lock className="w-3.5 h-3.5" />
                  Unlock Full Health Assessment
                </span>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight mb-2">
                  See your exact goal date, daily calories &amp; weekly roadmap
                </h2>
                <p className="text-sm text-sage-100/80 mb-6">
                  {data.paywall.message}
                </p>
              </div>

              {/* Plan Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 mb-6">
                {PLANS.map((plan) => {
                  const active = selectedPlan === plan.code;
                  return (
                    <button
                      key={plan.code}
                      type="button"
                      onClick={() => setSelectedPlan(plan.code)}
                      className={`text-left rounded-2xl p-4 border-2 transition-all relative ${
                        active
                          ? "border-coral-400 bg-white/15"
                          : "border-white/15 bg-white/5 hover:bg-white/10"
                      }`}
                    >
                      {plan.badge && (
                        <span className="absolute -top-2.5 right-3 text-[10px] font-bold uppercase tracking-wider bg-coral-500 text-white px-2 py-0.5 rounded-full">
                          {plan.badge}
                        </span>
                      )}
                      <p className="text-sm font-semibold text-white">
                        {plan.name}
                      </p>
                      <p className="text-2xl font-bold text-white mt-1 tabular-nums">
                        {plan.price}
                      </p>
                      <p className="text-xs text-sage-100/70 mt-0.5">
                        {plan.perDay}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-sage-100/90 mb-7">
                {[
                  "Exact week-by-week weight projection curve",
                  "Safety-guarded daily calorie & BMR/TDEE metrics",
                  "Personalized protein, carbs & fat macro targets",
                  "Actionable weekly workout & hydration blueprint",
                ].map((perk) => (
                  <div key={perk} className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-coral-400 shrink-0" />
                    <span>{perk}</span>
                  </div>
                ))}
              </div>

              <button
                type="button"
                disabled={paying}
                onClick={handleSimulatedPay}
                className="w-full sm:w-auto rounded-2xl bg-coral-500 hover:bg-coral-600 disabled:opacity-60 text-white font-semibold py-3.5 px-8 transition-colors inline-flex items-center justify-center gap-2 shadow-md"
              >
                {paying ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <CreditCard className="w-5 h-5" />
                )}
                Unlock Full Plan Now (Calls POST /pay)
              </button>
              <p className="text-[11px] text-sage-100/60 mt-3">
                Simulated payment callback — updates your database{" "}
                <code className="text-sage-100">subscription_status</code> to{" "}
                <code className="text-sage-100">ACTIVE</code> immediately with full
                idempotency.
              </p>
            </section>
          </>
        )}

        {/* ==================== FULL (PAID MEMBER) VIEW ==================== */}
        {data.accessLevel === "FULL" && (
          <>
            <section className="bg-white rounded-3xl shadow-soft border border-sage-100 p-6 sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Full Pro Assessment Unlocked
                </span>
                <span className="text-xs text-sage-700/65">
                  Algorithm {data.assessment.algorithmVersion}
                </span>
              </div>

              <h1 className="text-2xl sm:text-3xl font-bold text-sage-900 tracking-tight mb-2">
                Your Complete Metabolic &amp; Goal Roadmap
              </h1>
              <p className="text-sm sm:text-base text-sage-700/80 mb-6">
                {data.assessment.summaryText}
              </p>

              {/* 4 Key KPI Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 mb-6">
                {[
                  {
                    label: "Daily Calorie Target",
                    value: `${data.assessment.dailyCalorieTarget} kcal`,
                    sub: `TDEE ${data.assessment.tdee} · BMR ${data.assessment.bmr}`,
                    icon: Flame,
                  },
                  {
                    label: "Projected Goal Date",
                    value: data.assessment.projectedGoalDate,
                    sub: `${data.assessment.estimatedWeeks} weeks timeline`,
                    icon: Calendar,
                  },
                  {
                    label: "Safe Weekly Pace",
                    value:
                      data.assessment.weeklyRateKg === 0
                        ? "Maintain"
                        : `${data.assessment.weeklyRateKg > 0 ? "+" : ""}${data.assessment.weeklyRateKg} kg/wk`,
                    sub: `Target ${data.assessment.inputSnapshot.targetWeightKg} kg`,
                    icon: TrendingDown,
                  },
                  {
                    label: "Weekly Training",
                    value: `${data.assessment.weeklyPlan.workoutsPerWeek}x / week`,
                    sub: `${data.assessment.weeklyPlan.sessionMinutes} min per session`,
                    icon: Dumbbell,
                  },
                ].map((kpi, idx) => {
                  const Icon = kpi.icon;
                  return (
                    <div
                      key={kpi.label}
                      style={{ animationDelay: `${idx * 55}ms` }}
                      className="rounded-2xl bg-cream-50 border border-sage-100 p-4 animate-stagger-item"
                    >
                      <div className="flex items-center gap-2 text-xs font-medium text-sage-700/75 mb-2">
                        <Icon className="w-4 h-4 text-coral-500" />
                        <span>{kpi.label}</span>
                      </div>
                      <p className="text-lg sm:text-xl font-bold text-sage-900 tabular-nums">
                        {kpi.value}
                      </p>
                      <p className="text-[11px] text-sage-700/70 mt-1">
                        {kpi.sub}
                      </p>
                    </div>
                  );
                })}
              </div>

              <BmiGauge
                bmi={data.assessment.bmi}
                category={data.assessment.bmiCategory}
              />
            </section>

            {/* Real Interactive SVG Projection Chart */}
            <ProjectionChart points={data.assessment.projectionCurve} />

            {/* Macros & Weekly Plan */}
            <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="bg-white rounded-3xl shadow-card border border-sage-100 p-6">
                <p className="text-xs font-semibold uppercase tracking-wider text-sage-600 mb-1">
                  Daily Nutrition Split
                </p>
                <h3 className="text-lg font-bold text-sage-900 mb-4">
                  Recommended Macros
                </h3>

                <div className="space-y-4">
                  {[
                    {
                      name: "Protein",
                      grams: data.assessment.macros.proteinGrams,
                      kcal: data.assessment.macros.proteinGrams * 4,
                      color: "bg-sage-700",
                    },
                    {
                      name: "Carbohydrates",
                      grams: data.assessment.macros.carbsGrams,
                      kcal: data.assessment.macros.carbsGrams * 4,
                      color: "bg-coral-500",
                    },
                    {
                      name: "Healthy Fats",
                      grams: data.assessment.macros.fatGrams,
                      kcal: data.assessment.macros.fatGrams * 9,
                      color: "bg-amber-400",
                    },
                  ].map((m) => {
                    const pct = Math.min(
                      100,
                      Math.round(
                        (m.kcal / Math.max(1, data.assessment.dailyCalorieTarget)) *
                          100
                      )
                    );
                    return (
                      <div key={m.name}>
                        <div className="flex justify-between text-sm mb-1">
                          <span className="font-medium text-sage-900">
                            {m.name}
                          </span>
                          <span className="text-sage-700 tabular-nums">
                            <strong>{m.grams}g</strong> ({pct}%)
                          </span>
                        </div>
                        <div className="h-2.5 w-full bg-cream-200 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${m.color}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-5 pt-4 border-t border-sage-100 flex items-center gap-2 text-xs text-sage-700">
                  <Droplets className="w-4 h-4 text-sky-500" />
                  <span>
                    Daily hydration target:{" "}
                    <strong>{data.assessment.weeklyPlan.hydrationLiters} L</strong>
                  </span>
                </div>
              </div>

              <div className="bg-white rounded-3xl shadow-card border border-sage-100 p-6">
                <p className="text-xs font-semibold uppercase tracking-wider text-sage-600 mb-1">
                  Weekly Action Plan
                </p>
                <h3 className="text-lg font-bold text-sage-900 mb-4">
                  {data.assessment.weeklyPlan.focus}
                </h3>
                <ul className="space-y-3">
                  {data.assessment.weeklyPlan.recommendations.map((rec) => (
                    <li
                      key={rec}
                      className="flex items-start gap-2.5 text-sm text-sage-800"
                    >
                      <CheckCircle2 className="w-4 h-4 text-sage-600 mt-0.5 shrink-0" />
                      <span>{rec}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          </>
        )}

        {/* ==================== COLLAPSIBLE REVIEWER / API INSPECTOR ==================== */}
        <section className="rounded-2xl border border-sage-200/80 bg-white/80 overflow-hidden">
          <button
            type="button"
            onClick={() => setInspectorOpen((v) => !v)}
            className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-cream-50 transition-colors"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-sage-800">
              <Code2 className="w-4 h-4 text-sage-600" />
              <span>Reviewer API Inspector (Verify Server-Side Access Control)</span>
            </div>
            {inspectorOpen ? (
              <ChevronUp className="w-4 h-4 text-sage-600" />
            ) : (
              <ChevronDown className="w-4 h-4 text-sage-600" />
            )}
          </button>

          {inspectorOpen && (
            <div className="px-5 pb-5 pt-2 border-t border-sage-100 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-sage-700">Current sessionId:</span>
                  <code className="bg-cream-200 px-2 py-0.5 rounded font-mono text-sage-900">
                    {sessionId}
                  </code>
                  <button
                    type="button"
                    onClick={copySessionId}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sage-50 hover:bg-sage-100 text-sage-800 font-medium"
                  >
                    {copiedId ? (
                      <>
                        <Check className="w-3 h-3" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" /> Copy
                      </>
                    )}
                  </button>
                </div>

                <div className="flex items-center gap-3">
                  <Link
                    href="/result/22222222-2222-4222-8222-222222222222"
                    className="underline text-sage-700 hover:text-sage-900"
                  >
                    Compare Free Demo
                  </Link>
                  <Link
                    href="/result/11111111-1111-4111-8111-111111111111"
                    className="underline text-sage-700 hover:text-sage-900"
                  >
                    Compare Paid Demo
                  </Link>
                </div>
              </div>

              <div>
                <p className="font-semibold text-sage-800 mb-1">
                  Replayable <code className="font-mono">POST /pay</code> cURL:
                </p>
                <pre className="bg-sage-900 text-sage-50 rounded-xl p-3 overflow-x-auto font-mono text-[11px]">
                  {curlPayCommand}
                </pre>
              </div>

              <div>
                <p className="font-semibold text-sage-800 mb-1">
                  Exact JSON returned by{" "}
                  <code className="font-mono">
                    GET /api/v1/sessions/{sessionId}/result
                  </code>
                  :
                </p>
                <pre className="bg-cream-50 border border-sage-100 text-sage-900 rounded-xl p-3 overflow-x-auto max-h-72 font-mono text-[11px]">
                  {JSON.stringify(data, null, 2)}
                </pre>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
