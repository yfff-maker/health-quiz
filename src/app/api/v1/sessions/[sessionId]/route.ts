import { NextRequest, NextResponse } from "next/server";
import {
  attachSessionCookie,
  handleRouteError,
} from "@/server/http/route-utils";
import { quizService } from "@/server/services/quiz.service";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ sessionId: string }> }
) {
  try {
    const { sessionId } = await context.params;
    const progress = await quizService.getSessionProgress(sessionId);
    const response = NextResponse.json(progress, { status: 200 });
    return attachSessionCookie(response, progress.sessionId, request);
  } catch (err) {
    return handleRouteError(err);
  }
}
