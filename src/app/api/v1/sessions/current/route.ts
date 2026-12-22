import { NextRequest, NextResponse } from "next/server";
import { isAppError } from "@/server/errors/app-error";
import {
  SESSION_COOKIE_NAME,
  handleRouteError,
} from "@/server/http/route-utils";
import { quizService } from "@/server/services/quiz.service";

export async function GET(request: NextRequest) {
  try {
    const cookieSessionId = request.cookies.get(SESSION_COOKIE_NAME)?.value;
    if (!cookieSessionId) {
      return NextResponse.json({ session: null }, { status: 200 });
    }

    try {
      const progress = await quizService.getSessionProgress(cookieSessionId);
      return NextResponse.json({ session: progress }, { status: 200 });
    } catch (err) {
      if (
        isAppError(err) &&
        (err.code === "SESSION_NOT_FOUND" || err.code === "INVALID_SESSION_ID")
      ) {
        const res = NextResponse.json({ session: null }, { status: 200 });
        res.cookies.delete(SESSION_COOKIE_NAME);
        return res;
      }
      throw err;
    }
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function DELETE() {
  const res = NextResponse.json({ cleared: true }, { status: 200 });
  res.cookies.delete(SESSION_COOKIE_NAME);
  return res;
}
