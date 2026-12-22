import React from "react";
import { ResultView } from "@/components/result/ResultView";

export default async function ResultPage(context: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = await context.params;
  return <ResultView sessionId={sessionId} />;
}
