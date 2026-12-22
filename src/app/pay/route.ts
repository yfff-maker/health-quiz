import { NextRequest, NextResponse } from "next/server";
import {
  handleRouteError,
  parseJsonBody,
} from "@/server/http/route-utils";
import { quizService } from "@/server/services/quiz.service";

/**
 * Mock payment callback endpoint (`POST /pay`).
 * Idempotent: replaying with the same sessionId/idempotencyKey activates subscription safely without duplicate charges.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await parseJsonBody(request);
    const paymentResult = await quizService.processMockPayment(body);
    return NextResponse.json(paymentResult, { status: 200 });
  } catch (err) {
    return handleRouteError(err);
  }
}
