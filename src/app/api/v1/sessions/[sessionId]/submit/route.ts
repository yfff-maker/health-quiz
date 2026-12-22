import { NextRequest, NextResponse } from "next/server";
import { handleRouteError } from "@/server/http/route-utils";
import { quizService } from "@/server/services/quiz.service";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ sessionId: string }> }
) {
  try {
    const { sessionId } = await context.params;
    const result = await quizService.submitSession(sessionId);
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    return handleRouteError(err);
  }
}
