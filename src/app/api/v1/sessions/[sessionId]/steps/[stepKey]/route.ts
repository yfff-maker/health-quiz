import { NextRequest, NextResponse } from "next/server";
import {
  handleRouteError,
  parseJsonBody,
} from "@/server/http/route-utils";
import { quizService } from "@/server/services/quiz.service";

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ sessionId: string; stepKey: string }> }
) {
  try {
    const { sessionId, stepKey } = await context.params;
    const body = await parseJsonBody(request);
    const saved = await quizService.saveStep(sessionId, stepKey, body);
    return NextResponse.json(saved, { status: 200 });
  } catch (err) {
    return handleRouteError(err);
  }
}
