import { NextRequest, NextResponse } from "next/server";
import { handleRouteError } from "@/server/http/route-utils";
import { quizService } from "@/server/services/quiz.service";

/**
 * Server-side subscription guard & differentiated response endpoint.
 * Intentionally ignores any client-supplied query params or headers attempting to spoof subscription status.
 */
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ sessionId: string }> }
) {
  try {
    const { sessionId } = await context.params;
    const result = await quizService.getAssessmentResult(sessionId);
    return NextResponse.json(result, {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
