"use client";

import React from "react";

interface BmiGaugeProps {
  bmi: number;
  category: "UNDERWEIGHT" | "NORMAL" | "OVERWEIGHT" | "OBESE";
}

const CATEGORY_STYLES: Record<
  BmiGaugeProps["category"],
  { label: string; badgeClass: string }
> = {
  UNDERWEIGHT: {
    label: "Underweight",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
  },
  NORMAL: {
    label: "Healthy Normal",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  OVERWEIGHT: {
    label: "Overweight",
    badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
  },
  OBESE: {
    label: "Obese",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
  },
};

export function BmiGauge({ bmi, category }: BmiGaugeProps) {
  // Clamp pointer visually across BMI 15..40
  const clamped = Math.min(40, Math.max(15, bmi));
  const pct = ((clamped - 15) / (40 - 15)) * 100;
  const meta = CATEGORY_STYLES[category];

  return (
    <div className="rounded-2xl bg-cream-50 border border-sage-100 p-5">
      <div className="flex items-center justify-between mb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-sage-700/70">
            Body Mass Index (BMI)
          </p>
          <p className="text-3xl font-bold text-sage-900 tabular-nums mt-0.5">
            {bmi.toFixed(1)}
          </p>
        </div>
        <span
          className={`text-xs font-semibold px-3 py-1 rounded-full border ${meta.badgeClass}`}
        >
          {meta.label}
        </span>
      </div>

      <div className="relative pt-5 pb-2">
        {/* Pointer */}
        <div
          className="absolute top-0 -translate-x-1/2 transition-all duration-700 ease-out"
          style={{ left: `${pct}%` }}
        >
          <div className="px-2 py-0.5 rounded-md bg-sage-900 text-white text-[11px] font-semibold tabular-nums shadow-sm">
            You
          </div>
          <div className="w-0 h-0 border-l-4 border-r-4 border-t-4 border-l-transparent border-r-transparent border-t-sage-900 mx-auto" />
        </div>

        {/* Spectrum bar */}
        <div className="h-3 w-full rounded-full overflow-hidden flex shadow-inner">
          <div className="h-full bg-sky-400" style={{ width: "14%" }} />
          <div className="h-full bg-emerald-500" style={{ width: "26%" }} />
          <div className="h-full bg-amber-400" style={{ width: "20%" }} />
          <div className="h-full bg-rose-400" style={{ width: "40%" }} />
        </div>

        <div className="flex justify-between text-[11px] text-sage-700/65 mt-2 tabular-nums">
          <span>15</span>
          <span>18.5</span>
          <span>25</span>
          <span>30</span>
          <span>40</span>
        </div>
      </div>
    </div>
  );
}
