import React, { Suspense } from "react";
import { QuizFunnel } from "@/components/quiz/QuizFunnel";

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-sm text-sage-700">
          Loading VitalPath…
        </div>
      }
    >
      <QuizFunnel />
    </Suspense>
  );
}
