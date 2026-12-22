"use client";

import React from "react";
import { Lock } from "lucide-react";
import type { ProjectionPoint } from "@/server/domain/health-assessment.engine";

interface ProjectionChartProps {
  points?: ProjectionPoint[];
  locked?: boolean;
  onUnlockClick?: () => void;
}

export function ProjectionChart({
  points,
  locked = false,
  onUnlockClick,
}: ProjectionChartProps) {
  if (locked || !points || points.length < 2) {
    // Decorative placeholder SVG only — zero real user curve data exists in the client!
    return (
      <div className="relative rounded-2xl border border-sage-100 bg-cream-50 p-6 overflow-hidden">
        <div className="select-none pointer-events-none blur-[6px] opacity-60">
          <div className="flex justify-between text-xs text-sage-700 mb-3">
            <span>Week 0</span>
            <span>Midpoint</span>
            <span>Target Date</span>
          </div>
          <svg
            viewBox="0 0 600 180"
            className="w-full h-44"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="lockedFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#E06D53" stopOpacity="0.35" />
                <stop offset="100%" stopColor="#E06D53" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            <path
              d="M 20 35 C 160 55, 290 105, 580 145 L 580 175 L 20 175 Z"
              fill="url(#lockedFill)"
            />
            <path
              d="M 20 35 C 160 55, 290 105, 580 145"
              fill="none"
              stroke="#E06D53"
              strokeWidth="4"
              strokeLinecap="round"
            />
          </svg>
        </div>

        <div className="absolute inset-0 bg-white/55 backdrop-blur-[2px] flex flex-col items-center justify-center text-center px-6">
          <div className="w-11 h-11 rounded-2xl bg-sage-900 text-white flex items-center justify-center mb-3 shadow-sm">
            <Lock className="w-5 h-5" />
          </div>
          <p className="font-semibold text-sage-900 text-base">
            Weight Projection Curve Locked
          </p>
          <p className="text-xs text-sage-700/80 max-w-sm mt-1">
            Protected on the server: non-member API responses physically omit
            projection points, exact goal date, and calorie targets.
          </p>
          {onUnlockClick && (
            <button
              type="button"
              onClick={onUnlockClick}
              className="mt-4 rounded-xl bg-coral-500 hover:bg-coral-600 text-white text-xs font-semibold px-4 py-2 transition-colors shadow-sm"
            >
              Unlock Full Projection
            </button>
          )}
        </div>
      </div>
    );
  }

  const width = 620;
  const height = 210;
  const padX = 36;
  const padTop = 28;
  const padBottom = 34;

  const weights = points.map((p) => p.expectedWeightKg);
  const minW = Math.min(...weights);
  const maxW = Math.max(...weights);
  const spanW = Math.max(2, maxW - minW);
  const yMin = minW - spanW * 0.18;
  const yMax = maxW + spanW * 0.18;

  const coords = points.map((pt, idx) => {
    const x =
      padX +
      (idx / Math.max(1, points.length - 1)) * (width - padX * 2);
    const y =
      padTop +
      ((yMax - pt.expectedWeightKg) / Math.max(0.1, yMax - yMin)) *
        (height - padTop - padBottom);
    return { ...pt, x, y };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(" ");

  const first = coords[0]!;
  const last = coords[coords.length - 1]!;
  const areaPath = `${linePath} L ${last.x.toFixed(1)} ${(height - padBottom).toFixed(1)} L ${first.x.toFixed(1)} ${(height - padBottom).toFixed(1)} Z`;

  const mid = coords[Math.floor(coords.length / 2)]!;

  return (
    <div className="rounded-2xl border border-sage-100 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-sage-600">
            Personalized Forecast
          </p>
          <h3 className="text-base font-bold text-sage-900">
            Week-by-Week Weight Trajectory
          </h3>
        </div>
        <div className="text-xs text-sage-700 bg-sage-50 px-3 py-1 rounded-full font-medium tabular-nums">
          {first.expectedWeightKg} kg →{" "}
          <strong className="text-sage-900">{last.expectedWeightKg} kg</strong>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-52 overflow-visible"
        role="img"
        aria-label="Weight projection curve"
      >
        <defs>
          <linearGradient id="curveArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2B654C" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#2B654C" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Horizontal subtle guides */}
        {[0, 0.5, 1].map((t) => {
          const gy = padTop + t * (height - padTop - padBottom);
          return (
            <line
              key={t}
              x1={padX}
              x2={width - padX}
              y1={gy}
              y2={gy}
              stroke="#E6EFE9"
              strokeDasharray="4 4"
            />
          );
        })}

        <path d={areaPath} fill="url(#curveArea)" />
        <path
          d={linePath}
          fill="none"
          stroke="#1F4D3A"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Key points: start, mid, end */}
        {[first, mid, last].map((pt, i) => (
          <g key={`${pt.week}-${i}`}>
            <circle
              cx={pt.x}
              cy={pt.y}
              r={i === 2 ? 6.5 : 5}
              fill={i === 2 ? "#E06D53" : "#1F4D3A"}
              stroke="#FFFFFF"
              strokeWidth="2.5"
            />
            <text
              x={pt.x}
              y={pt.y - 12}
              textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"}
              className="fill-sage-900 text-[11px] font-semibold"
            >
              {pt.expectedWeightKg} kg
            </text>
            <text
              x={pt.x}
              y={height - 10}
              textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"}
              className="fill-sage-700/70 text-[10px]"
            >
              {pt.date}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
