import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { SubscriptionStatus } from "@prisma/client";
import { prisma } from "@/server/db/prisma";
import { PROTECTED_ASSESSMENT_FIELDS } from "@/server/serializers/assessment.serializer";
import { SESSION_COOKIE_NAME } from "@/server/http/route-utils";

import { POST as createSessionRoute } from "@/app/api/v1/sessions/route";
import { GET as getCurrentSessionRoute } from "@/app/api/v1/sessions/current/route";
import { GET as getSessionRoute } from "@/app/api/v1/sessions/[sessionId]/route";
import { PUT as putStepRoute } from "@/app/api/v1/sessions/[sessionId]/steps/[stepKey]/route";
import { POST as submitSessionRoute } from "@/app/api/v1/sessions/[sessionId]/submit/route";
import { GET as getResultRoute } from "@/app/api/v1/sessions/[sessionId]/result/route";
import { POST as payRoute } from "@/app/pay/route";

const BASE_URL = "http://localhost:3000";

function makeJsonRequest(
  path: string,
  method: string,
  body?: unknown,
  headers: Record<string, string> = {}
): NextRequest {
  return new NextRequest(`${BASE_URL}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

function collectAllObjectKeys(obj: unknown, out = new Set<string>()): Set<string> {
  if (!obj || typeof obj !== "object") return out;
  if (Array.isArray(obj)) {
    for (const item of obj) collectAllObjectKeys(item, out);
    return out;
  }
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    out.add(k);
    collectAllObjectKeys(v, out);
  }
  return out;
}

const createdUserIds: string[] = [];

async function createTrackedSession() {
  const res = await createSessionRoute(makeJsonRequest("/api/v1/sessions", "POST", {}));
  expect(res.status).toBe(201);
  const data = await res.json();
  createdUserIds.push(data.userId);
  return { res, data };
}

describe("Health Quiz API — Real PostgreSQL Integration & E2E Tests", () => {
  beforeAll(async () => {
    await prisma.$queryRaw`SELECT 1`;
  });

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await prisma.$disconnect();
  });

  describe("Stage 1: Step-by-step Persistence, Progress Recovery, Out-of-order, Duplicate & Concurrency", () => {
    it("persists incremental steps and recovers full progress via HttpOnly cookie and explicit sessionId", async () => {
      const { res: createRes, data: created } = await createTrackedSession();
      const setCookie = createRes.headers.get("set-cookie") ?? "";
      expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=${created.sessionId}`);
      expect(setCookie.toLowerCase()).toContain("httponly");
      expect(setCookie.toLowerCase()).toContain("max-age=2592000");

      // Step 1: gender
      const s1 = await putStepRoute(
        makeJsonRequest(`/api/v1/sessions/${created.sessionId}/steps/gender`, "PUT", {
          gender: "female",
        }),
        { params: Promise.resolve({ sessionId: created.sessionId, stepKey: "gender" }) }
      );
      expect(s1.status).toBe(200);

      // Step 2: goal
      const s2 = await putStepRoute(
        makeJsonRequest(`/api/v1/sessions/${created.sessionId}/steps/goal`, "PUT", {
          goal: "lose_weight",
        }),
        { params: Promise.resolve({ sessionId: created.sessionId, stepKey: "goal" }) }
      );
      expect(s2.status).toBe(200);

      // Step 3: body_metrics
      const s3 = await putStepRoute(
        makeJsonRequest(`/api/v1/sessions/${created.sessionId}/steps/body_metrics`, "PUT", {
          age: 29,
          heightCm: 166,
          weightKg: 68,
        }),
        { params: Promise.resolve({ sessionId: created.sessionId, stepKey: "body_metrics" }) }
      );
      expect(s3.status).toBe(200);

      // Simulate user closing page & reopening "/": restore via cookie only
      const cookieRecoverRes = await getCurrentSessionRoute(
        new NextRequest(`${BASE_URL}/api/v1/sessions/current`, {
          method: "GET",
          headers: { cookie: `${SESSION_COOKIE_NAME}=${created.sessionId}` },
        })
      );
      expect(cookieRecoverRes.status).toBe(200);
      const cookieRecovered = await cookieRecoverRes.json();
      expect(cookieRecovered.session.sessionId).toBe(created.sessionId);
      expect(cookieRecovered.session.completedSteps).toEqual([
        "gender",
        "goal",
        "body_metrics",
      ]);
      expect(cookieRecovered.session.currentStep).toBe("target_weight");
      expect(cookieRecovered.session.steps.body_metrics).toEqual({
        age: 29,
        heightCm: 166,
        weightKg: 68,
      });

      // Also verify explicit sessionId recovery
      const explicitRes = await getSessionRoute(
        new NextRequest(`${BASE_URL}/api/v1/sessions/${created.sessionId}`),
        { params: Promise.resolve({ sessionId: created.sessionId }) }
      );
      expect(explicitRes.status).toBe(200);
      const explicitData = await explicitRes.json();
      expect(explicitData.missingRequiredSteps).toEqual([
        "target_weight",
        "activity_level",
      ]);
    });

    it("handles out-of-order and duplicate step submissions without regressing progress or creating duplicate rows", async () => {
      const { data: created } = await createTrackedSession();
      const sid = created.sessionId;

      // Submit step 4 (activity_level) BEFORE step 0 (gender)
      const outOfOrder = await putStepRoute(
        makeJsonRequest(`/api/v1/sessions/${sid}/steps/activity_level`, "PUT", {
          activityLevel: "active",
        }),
        { params: Promise.resolve({ sessionId: sid, stepKey: "activity_level" }) }
      );
      expect(outOfOrder.status).toBe(200);
      const outOfOrderBody = await outOfOrder.json();
      expect(outOfOrderBody.maxReachedStep).toBe(5);

      // Now submit earlier step 0 (gender) — maxReachedStep MUST NOT regress
      const earlierStep = await putStepRoute(
        makeJsonRequest(`/api/v1/sessions/${sid}/steps/gender`, "PUT", {
          gender: "male",
        }),
        { params: Promise.resolve({ sessionId: sid, stepKey: "gender" }) }
      );
      expect(earlierStep.status).toBe(200);
      const earlierBody = await earlierStep.json();
      expect(earlierBody.maxReachedStep).toBe(5);

      // Duplicate submission to overwrite gender
      const overwrite = await putStepRoute(
        makeJsonRequest(`/api/v1/sessions/${sid}/steps/gender`, "PUT", {
          gender: "female",
        }),
        { params: Promise.resolve({ sessionId: sid, stepKey: "gender" }) }
      );
      expect(overwrite.status).toBe(200);
      const overwriteBody = await overwrite.json();
      expect(overwriteBody.revision).toBe(2);

      const dbRows = await prisma.quizStepResponse.findMany({
        where: { sessionId: sid, stepKey: "gender" },
      });
      expect(dbRows).toHaveLength(1);
      expect(dbRows[0]?.payload).toEqual({ gender: "female" });
    });

    it("survives concurrent writes across different steps AND 10-way concurrent writes to the same step without lost updates or 500s", async () => {
      const { data: created } = await createTrackedSession();
      const sid = created.sessionId;

      // 1. Concurrent updates to 5 distinct steps simultaneously
      const distinctResponses = await Promise.all([
        putStepRoute(
          makeJsonRequest(`/api/v1/sessions/${sid}/steps/gender`, "PUT", { gender: "male" }),
          { params: Promise.resolve({ sessionId: sid, stepKey: "gender" }) }
        ),
        putStepRoute(
          makeJsonRequest(`/api/v1/sessions/${sid}/steps/goal`, "PUT", { goal: "lose_weight" }),
          { params: Promise.resolve({ sessionId: sid, stepKey: "goal" }) }
        ),
        putStepRoute(
          makeJsonRequest(`/api/v1/sessions/${sid}/steps/body_metrics`, "PUT", {
            age: 32,
            heightCm: 176,
            weightKg: 82,
          }),
          { params: Promise.resolve({ sessionId: sid, stepKey: "body_metrics" }) }
        ),
        putStepRoute(
          makeJsonRequest(`/api/v1/sessions/${sid}/steps/target_weight`, "PUT", {
            targetWeightKg: 74,
          }),
          { params: Promise.resolve({ sessionId: sid, stepKey: "target_weight" }) }
        ),
        putStepRoute(
          makeJsonRequest(`/api/v1/sessions/${sid}/steps/activity_level`, "PUT", {
            activityLevel: "moderate",
          }),
          { params: Promise.resolve({ sessionId: sid, stepKey: "activity_level" }) }
        ),
      ]);

      for (const r of distinctResponses) {
        expect(r.status).toBe(200);
      }

      const progressRes = await getSessionRoute(
        new NextRequest(`${BASE_URL}/api/v1/sessions/${sid}`),
        { params: Promise.resolve({ sessionId: sid }) }
      );
      const progress = await progressRes.json();
      expect(progress.completedSteps).toHaveLength(5);
      expect(progress.missingRequiredSteps).toEqual([]);

      // 2. 10-way simultaneous updates to the SAME step (tests PostgreSQL ON CONFLICT atomicity)
      const sameStepResponses = await Promise.all(
        Array.from({ length: 10 }, (_, idx) =>
          putStepRoute(
            makeJsonRequest(`/api/v1/sessions/${sid}/steps/target_weight`, "PUT", {
              targetWeightKg: 70 + (idx % 5),
            }),
            { params: Promise.resolve({ sessionId: sid, stepKey: "target_weight" }) }
          )
        )
      );

      for (const r of sameStepResponses) {
        expect(r.status).toBe(200);
      }

      const rows = await prisma.quizStepResponse.findMany({
        where: { sessionId: sid, stepKey: "target_weight" },
      });
      expect(rows).toHaveLength(1);
      // 1 initial write + 10 concurrent writes = revision 11
      expect(rows[0]?.revision).toBe(11);
    });
  });

  describe("Validation, Illegal Injection Blocking & Error State Machine", () => {
    it("blocks malformed JSON, invalid UUIDs, out-of-range numbers, and mass assignment", async () => {
      const { data: created } = await createTrackedSession();
      const sid = created.sessionId;

      // Malformed JSON
      const badJsonRes = await putStepRoute(
        new NextRequest(`${BASE_URL}/api/v1/sessions/${sid}/steps/gender`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: "{not-valid-json",
        }),
        { params: Promise.resolve({ sessionId: sid, stepKey: "gender" }) }
      );
      expect(badJsonRes.status).toBe(400);
      expect((await badJsonRes.json()).error.code).toBe("INVALID_JSON");

      // SQLi in sessionId
      const sqliRes = await getSessionRoute(
        new NextRequest(`${BASE_URL}/api/v1/sessions/' OR 1=1--`),
        { params: Promise.resolve({ sessionId: "' OR 1=1--" }) }
      );
      expect(sqliRes.status).toBe(400);
      expect((await sqliRes.json()).error.code).toBe("INVALID_SESSION_ID");

      // Out-of-bounds height & negative weight
      const oobRes = await putStepRoute(
        makeJsonRequest(`/api/v1/sessions/${sid}/steps/body_metrics`, "PUT", {
          age: 25,
          heightCm: 9999,
          weightKg: -50,
        }),
        { params: Promise.resolve({ sessionId: sid, stepKey: "body_metrics" }) }
      );
      expect(oobRes.status).toBe(400);
      expect((await oobRes.json()).error.code).toBe("VALIDATION_ERROR");

      // Mass assignment attempt
      const massAssignRes = await putStepRoute(
        makeJsonRequest(`/api/v1/sessions/${sid}/steps/gender`, "PUT", {
          gender: "female",
          subscriptionStatus: "ACTIVE",
        }),
        { params: Promise.resolve({ sessionId: sid, stepKey: "gender" }) }
      );
      expect(massAssignRes.status).toBe(400);
      expect((await massAssignRes.json()).error.code).toBe("VALIDATION_ERROR");

      // Calling /result before /submit returns 409 ASSESSMENT_NOT_READY
      const earlyResult = await getResultRoute(
        new NextRequest(`${BASE_URL}/api/v1/sessions/${sid}/result`),
        { params: Promise.resolve({ sessionId: sid }) }
      );
      expect(earlyResult.status).toBe(409);
      expect((await earlyResult.json()).error.code).toBe("ASSESSMENT_NOT_READY");

      // Calling /submit with missing steps returns 422 INCOMPLETE_STEPS
      const incompleteSubmit = await submitSessionRoute(
        makeJsonRequest(`/api/v1/sessions/${sid}/submit`, "POST"),
        { params: Promise.resolve({ sessionId: sid }) }
      );
      expect(incompleteSubmit.status).toBe(422);
      const incompleteBody = await incompleteSubmit.json();
      expect(incompleteBody.error.code).toBe("INCOMPLETE_STEPS");
      expect(incompleteBody.error.details.missingSteps).toHaveLength(5);
    });

    it("rejects contradictory cross-step goal (lose_weight with targetWeightKg > weightKg) on submit", async () => {
      const { data: created } = await createTrackedSession();
      const sid = created.sessionId;

      await putStepRoute(
        makeJsonRequest(`/api/v1/sessions/${sid}/steps/gender`, "PUT", { gender: "female" }),
        { params: Promise.resolve({ sessionId: sid, stepKey: "gender" }) }
      );
      await putStepRoute(
        makeJsonRequest(`/api/v1/sessions/${sid}/steps/goal`, "PUT", { goal: "lose_weight" }),
        { params: Promise.resolve({ sessionId: sid, stepKey: "goal" }) }
      );
      await putStepRoute(
        makeJsonRequest(`/api/v1/sessions/${sid}/steps/body_metrics`, "PUT", {
          age: 28,
          heightCm: 165,
          weightKg: 60,
        }),
        { params: Promise.resolve({ sessionId: sid, stepKey: "body_metrics" }) }
      );
      await putStepRoute(
        makeJsonRequest(`/api/v1/sessions/${sid}/steps/target_weight`, "PUT", {
          targetWeightKg: 70, // Contradicts lose_weight!
        }),
        { params: Promise.resolve({ sessionId: sid, stepKey: "target_weight" }) }
      );
      await putStepRoute(
        makeJsonRequest(`/api/v1/sessions/${sid}/steps/activity_level`, "PUT", {
          activityLevel: "light",
        }),
        { params: Promise.resolve({ sessionId: sid, stepKey: "activity_level" }) }
      );

      const submitRes = await submitSessionRoute(
        makeJsonRequest(`/api/v1/sessions/${sid}/submit`, "POST"),
        { params: Promise.resolve({ sessionId: sid }) }
      );
      expect(submitRes.status).toBe(422);
      expect((await submitRes.json()).error.code).toBe("UNREALISTIC_GOAL");
    });
  });

  describe("Stages 2 & 3 E2E: Calculation, Auth Differentiation, Anti-Tampering & /pay Idempotency", () => {
    it("transitions result cleanly from masked PREVIEW to FULL after POST /pay and stays idempotent on replay", async () => {
      const { data: created } = await createTrackedSession();
      const sid = created.sessionId;
      const uid = created.userId;

      // Complete all 5 required steps
      await putStepRoute(
        makeJsonRequest(`/api/v1/sessions/${sid}/steps/gender`, "PUT", { gender: "female" }),
        { params: Promise.resolve({ sessionId: sid, stepKey: "gender" }) }
      );
      await putStepRoute(
        makeJsonRequest(`/api/v1/sessions/${sid}/steps/goal`, "PUT", { goal: "lose_weight" }),
        { params: Promise.resolve({ sessionId: sid, stepKey: "goal" }) }
      );
      await putStepRoute(
        makeJsonRequest(`/api/v1/sessions/${sid}/steps/body_metrics`, "PUT", {
          age: 30,
          heightCm: 165,
          weightKg: 68,
        }),
        { params: Promise.resolve({ sessionId: sid, stepKey: "body_metrics" }) }
      );
      await putStepRoute(
        makeJsonRequest(`/api/v1/sessions/${sid}/steps/target_weight`, "PUT", {
          targetWeightKg: 58,
        }),
        { params: Promise.resolve({ sessionId: sid, stepKey: "target_weight" }) }
      );
      await putStepRoute(
        makeJsonRequest(`/api/v1/sessions/${sid}/steps/activity_level`, "PUT", {
          activityLevel: "moderate",
        }),
        { params: Promise.resolve({ sessionId: sid, stepKey: "activity_level" }) }
      );

      // Submit & trigger server-side calculation
      const submitRes = await submitSessionRoute(
        makeJsonRequest(`/api/v1/sessions/${sid}/submit`, "POST"),
        { params: Promise.resolve({ sessionId: sid }) }
      );
      expect(submitRes.status).toBe(200);
      const submitData = await submitRes.json();
      expect(submitData.accessLevel).toBe("PREVIEW");
      expect(submitData.preview.bmi).toBe(25);

      // Verify DB persistence linked to user
      const persisted = await prisma.healthAssessment.findUnique({
        where: { sessionId: sid },
      });
      expect(persisted).not.toBeNull();
      expect(persisted?.userId).toBe(uid);

      // Non-member GET /result with forged query params & headers MUST STILL return PREVIEW with zero protected keys
      const tamperedRes = await getResultRoute(
        new NextRequest(
          `${BASE_URL}/api/v1/sessions/${sid}/result?subscription_status=ACTIVE&paid=true`,
          {
            method: "GET",
            headers: {
              "x-subscription-status": "ACTIVE",
              "x-is-paid": "true",
            },
          }
        ),
        { params: Promise.resolve({ sessionId: sid }) }
      );
      expect(tamperedRes.status).toBe(200);
      const previewBody = await tamperedRes.json();
      expect(previewBody.accessLevel).toBe("PREVIEW");
      expect(previewBody.isPaid).toBe(false);
      expect(previewBody.paywall.required).toBe(true);

      const previewKeys = collectAllObjectKeys(previewBody);
      for (const protectedField of PROTECTED_ASSESSMENT_FIELDS) {
        expect(previewKeys.has(protectedField)).toBe(false);
      }

      // Invoke POST /pay mock payment callback
      const payRes = await payRoute(
        makeJsonRequest("/pay", "POST", {
          sessionId: sid,
          planCode: "monthly_pro",
          idempotencyKey: `test-idem:${sid}`,
        })
      );
      expect(payRes.status).toBe(200);
      const payBody = await payRes.json();
      expect(payBody.subscriptionStatus).toBe(SubscriptionStatus.ACTIVE);
      expect(payBody.idempotentReplay).toBe(false);

      // Replay POST /pay concurrently (3 simultaneous replays) — must be idempotent, only 1 payment_events row
      const replayResponses = await Promise.all([
        payRoute(
          makeJsonRequest("/pay", "POST", {
            sessionId: sid,
            planCode: "monthly_pro",
            idempotencyKey: `test-idem:${sid}`,
          })
        ),
        payRoute(
          makeJsonRequest("/pay", "POST", {
            sessionId: sid,
            planCode: "monthly_pro",
            idempotencyKey: `test-idem:${sid}`,
          })
        ),
      ]);
      for (const r of replayResponses) {
        expect(r.status).toBe(200);
        const body = await r.json();
        expect(body.idempotentReplay).toBe(true);
        expect(body.paymentId).toBe(payBody.paymentId);
      }

      const eventCount = await prisma.paymentEvent.count({
        where: { sessionId: sid },
      });
      expect(eventCount).toBe(1);

      // Now GET /result MUST return FULL unlocked assessment
      const fullRes = await getResultRoute(
        new NextRequest(`${BASE_URL}/api/v1/sessions/${sid}/result`),
        { params: Promise.resolve({ sessionId: sid }) }
      );
      expect(fullRes.status).toBe(200);
      const fullBody = await fullRes.json();
      expect(fullBody.accessLevel).toBe("FULL");
      expect(fullBody.isPaid).toBe(true);
      expect(fullBody.subscriptionStatus).toBe("ACTIVE");
      expect(fullBody.assessment.dailyCalorieTarget).toBeGreaterThanOrEqual(1200);
      expect(fullBody.assessment.projectedGoalDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(fullBody.assessment.projectionCurve.length).toBeGreaterThanOrEqual(2);
      expect(fullBody.assessment.weeklyPlan.recommendations.length).toBeGreaterThan(0);

      // Editing a step after completion marks assessmentStale=true; re-submitting updates & clears stale flag
      const editAfterComplete = await putStepRoute(
        makeJsonRequest(`/api/v1/sessions/${sid}/steps/body_metrics`, "PUT", {
          age: 30,
          heightCm: 165,
          weightKg: 72,
        }),
        { params: Promise.resolve({ sessionId: sid, stepKey: "body_metrics" }) }
      );
      expect((await editAfterComplete.json()).assessmentStale).toBe(true);

      const resubmitRes = await submitSessionRoute(
        makeJsonRequest(`/api/v1/sessions/${sid}/submit`, "POST"),
        { params: Promise.resolve({ sessionId: sid }) }
      );
      const resubmitBody = await resubmitRes.json();
      expect(resubmitBody.assessmentStale).toBe(false);
      expect(resubmitBody.assessment.bmi).toBe(26.4);
    });

    it("downgrades an expired subscription back to PREVIEW automatically", async () => {
      const { data: created } = await createTrackedSession();
      const sid = created.sessionId;
      const uid = created.userId;

      await putStepRoute(
        makeJsonRequest(`/api/v1/sessions/${sid}/steps/gender`, "PUT", { gender: "male" }),
        { params: Promise.resolve({ sessionId: sid, stepKey: "gender" }) }
      );
      await putStepRoute(
        makeJsonRequest(`/api/v1/sessions/${sid}/steps/goal`, "PUT", { goal: "maintain" }),
        { params: Promise.resolve({ sessionId: sid, stepKey: "goal" }) }
      );
      await putStepRoute(
        makeJsonRequest(`/api/v1/sessions/${sid}/steps/body_metrics`, "PUT", {
          age: 35,
          heightCm: 175,
          weightKg: 70,
        }),
        { params: Promise.resolve({ sessionId: sid, stepKey: "body_metrics" }) }
      );
      await putStepRoute(
        makeJsonRequest(`/api/v1/sessions/${sid}/steps/target_weight`, "PUT", {
          targetWeightKg: 70,
        }),
        { params: Promise.resolve({ sessionId: sid, stepKey: "target_weight" }) }
      );
      await putStepRoute(
        makeJsonRequest(`/api/v1/sessions/${sid}/steps/activity_level`, "PUT", {
          activityLevel: "moderate",
        }),
        { params: Promise.resolve({ sessionId: sid, stepKey: "activity_level" }) }
      );
      await submitSessionRoute(
        makeJsonRequest(`/api/v1/sessions/${sid}/submit`, "POST"),
        { params: Promise.resolve({ sessionId: sid }) }
      );

      // Simulate an expired subscription in DB
      await prisma.subscription.update({
        where: { userId: uid },
        data: {
          subscriptionStatus: SubscriptionStatus.ACTIVE,
          expiresAt: new Date("2020-01-01T00:00:00.000Z"),
        },
      });

      const res = await getResultRoute(
        new NextRequest(`${BASE_URL}/api/v1/sessions/${sid}/result`),
        { params: Promise.resolve({ sessionId: sid }) }
      );
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.accessLevel).toBe("PREVIEW");
      expect(body.subscriptionStatus).toBe("EXPIRED");
      const keys = collectAllObjectKeys(body);
      for (const f of PROTECTED_ASSESSMENT_FIELDS) {
        expect(keys.has(f)).toBe(false);
      }
    });
  });
});
