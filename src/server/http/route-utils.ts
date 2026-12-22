import { NextRequest, NextResponse } from "next/server";
import { AppError, isAppError } from "@/server/errors/app-error";

export const SESSION_COOKIE_NAME = "hq_session_id";
const THIRTY_DAYS_SECONDS = 60 * 60 * 24 * 30;

export async function parseJsonBody(
  request: NextRequest,
  options: { allowEmpty?: boolean } = {}
): Promise<unknown> {
  const rawText = await request.text();
  if (!rawText.trim()) {
    if (options.allowEmpty) {
      return {};
    }
    throw new AppError(
      400,
      "INVALID_JSON",
      "Request body must be a valid JSON object."
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new AppError(
      400,
      "INVALID_JSON",
      "Malformed JSON in request body."
    );
  }

  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new AppError(
      400,
      "INVALID_JSON",
      "Request body must be a JSON object."
    );
  }

  return parsed;
}

export function shouldUseSecureCookie(request: NextRequest): boolean {
  const envFlag = process.env.COOKIE_SECURE?.toLowerCase();
  if (envFlag === "true") return true;
  if (envFlag === "false") return false;

  const forwardedProto = request.headers.get("x-forwarded-proto");
  if (forwardedProto) {
    return forwardedProto.split(",")[0]?.trim() === "https";
  }
  return request.nextUrl.protocol === "https:";
}

export function attachSessionCookie(
  response: NextResponse,
  sessionId: string,
  request: NextRequest
): NextResponse {
  response.cookies.set(SESSION_COOKIE_NAME, sessionId, {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookie(request),
    path: "/",
    maxAge: THIRTY_DAYS_SECONDS,
  });
  return response;
}

export function handleRouteError(err: unknown): NextResponse {
  if (isAppError(err)) {
    return NextResponse.json(
      {
        error: {
          code: err.code,
          message: err.message,
          ...(err.details !== undefined ? { details: err.details } : {}),
        },
      },
      { status: err.statusCode }
    );
  }

  console.error("[API Unhandled Error]", err);
  return NextResponse.json(
    {
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected server error occurred.",
      },
    },
    { status: 500 }
  );
}
