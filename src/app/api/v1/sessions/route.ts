import { NextRequest, NextResponse } from "next/server";
import {
  attachSessionCookie,
  handleRouteError,
  parseJsonBody,
} from "@/server/http/route-utils";
import { quizService } from "@/server/services/quiz.service";

export async function POST(request: NextRequest) {
  try {
    const body = await parseJsonBody(request, { allowEmpty: true });
    const created = await quizService.createSession(body);
    const response = NextResponse.json(created, { status: 201 });
    return attachSessionCookie(response, created.sessionId, request);
  } catch (err) {
    return handleRouteError(err);
  }
}
