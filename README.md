# VitalPath — Health Assessment Quiz Funnel (Full-Stack Challenge)

[![CI](https://github.com/yfff-maker/health-quiz/actions/workflows/ci.yml/badge.svg)](https://github.com/yfff-maker/health-quiz/actions/workflows/ci.yml)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8%20Strict-3178C6?logo=typescript&logoColor=white)](./tsconfig.json)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16%20%2B%20Prisma-336791?logo=postgresql&logoColor=white)](./prisma/schema.prisma)

A backend-first, production-structured health assessment funnel built with **Next.js (App Router) + TypeScript + Prisma + PostgreSQL 16 + Zod + Vitest + Docker Compose**.

Inspired by the **BetterMe Quiz Funnel** (`?flow=2117`), redesigned with server-side step persistence, atomic concurrency safety, strict server-enforced subscription access control, and full automated test verification.

---

## 1. Reviewer Quickstart & Pre-Seeded Comparison Sessions

> **Live Demo URL**: [https://8df0bebf8b7145789cbe16a4125b6588.codebuddy.cloudstudio.run](https://8df0bebf8b7145789cbe16a4125b6588.codebuddy.cloudstudio.run)

Two deterministic sessions with **identical body metrics** (`female`, `lose_weight`, `29y`, `166cm`, `68kg → 58kg`, `moderate`) are automatically seeded on startup so reviewers can immediately compare non-member vs. member responses:

| Role | `sessionId` | Result Page | API Endpoint |
|---|---|---|---|
| **Paid Member (`ACTIVE`)** | `11111111-1111-4111-8111-111111111111` | [Paid Result Page](https://8df0bebf8b7145789cbe16a4125b6588.codebuddy.cloudstudio.run/result/11111111-1111-4111-8111-111111111111) | `GET /api/v1/sessions/11111111-1111-4111-8111-111111111111/result` |
| **Free Preview (`FREE`)** | `22222222-2222-4222-8222-222222222222` | [Free Preview Page](https://8df0bebf8b7145789cbe16a4125b6588.codebuddy.cloudstudio.run/result/22222222-2222-4222-8222-222222222222) | `GET /api/v1/sessions/22222222-2222-4222-8222-222222222222/result` |

### Replayable `POST /pay` Callback (cURL)

```bash
# Public live demo URL (or replace with http://localhost:3000 for local testing)
BASE_URL="https://8df0bebf8b7145789cbe16a4125b6588.codebuddy.cloudstudio.run"
SESSION_ID="22222222-2222-4222-8222-222222222222"

# 1. Inspect non-member masked response (no projectionCurve / dailyCalorieTarget / macros / projectedGoalDate)
curl -s "$BASE_URL/api/v1/sessions/$SESSION_ID/result"

# 2. Trigger mock payment callback (idempotent — safe to replay multiple times)
curl -s -X POST "$BASE_URL/pay" \
  -H "Content-Type: application/json" \
  -d "{
    \"sessionId\": \"$SESSION_ID\",
    \"planCode\": \"monthly_pro\",
    \"idempotencyKey\": \"demo-replay-$SESSION_ID\"
  }"

# 3. Re-query result — now returns accessLevel: "FULL" with complete forecast & nutrition plan
curl -s "$BASE_URL/api/v1/sessions/$SESSION_ID/result"
```

A ready-to-import Postman collection is included at [`docs/postman_collection.json`](./docs/postman_collection.json).

---

## 2. Competitive Reverse-Engineering & Engineering Decisions

After walking through the full 48-step BetterMe flow (`?flow=2117`) and auditing its Network traffic:
- **What BetterMe does**: Creates a questionnaire UUID via `POST /api/v4/questionnaires` on step 1, caches all 40+ intermediate answers purely in browser `localStorage`, splits answers into `required` + `extra`, and submits once via `PUT /answers` at the end. Its paywall gives a free BMI Wellness Profile while locking personalized daily calories, recipes, and workout routines.
- **Our intentional upgrades**:
  1. **True Backend Step Persistence**: Instead of `localStorage`, every step calls `PUT /api/v1/sessions/:sessionId/steps/:stepKey` and persists atomically to PostgreSQL. Closing and reopening the browser restores progress via a 30-day `HttpOnly` cookie (`GET /api/v1/sessions/current`) or explicit `:sessionId`.
  2. **Concurrency-Safe Row Storage**: Each step is stored as an independent row in `quiz_step_responses` with `UNIQUE(session_id, step_key)` and raw PostgreSQL `INSERT ... ON CONFLICT DO UPDATE` + `GREATEST(max_reached_step, ...)`. Simultaneous or out-of-order requests never suffer lost updates or `P2002` race failures.
  3. **Whitelist Server-Side Access Control**: Protected fields (`bmr`, `tdee`, `dailyCalorieTarget`, `macros`, `weeklyRateKg`, `projectedGoalDate`, `projectionCurve`, `weeklyPlan`) are **physically omitted** from non-member JSON responses (never sent as `null` and never hidden purely via CSS blur).

---

## 3. Architecture & Directory Structure

```text
src/
├── app/
│   ├── page.tsx                                      # High-conversion Quiz Funnel UI
│   ├── result/[sessionId]/page.tsx                   # Result & Paywall UI + Reviewer Inspector
│   ├── pay/route.ts                                  # POST /pay (mock payment callback)
│   └── api/
│       ├── health/route.ts                           # GET /api/health (DB connectivity check)
│       └── v1/
│           ├── pay/route.ts                          # POST /api/v1/pay (alias)
│           └── sessions/
│               ├── route.ts                          # POST /api/v1/sessions
│               ├── current/route.ts                  # GET/DELETE /api/v1/sessions/current
│               └── [sessionId]/
│                   ├── route.ts                      # GET /api/v1/sessions/:sessionId
│                   ├── steps/[stepKey]/route.ts      # PUT .../steps/:stepKey
│                   ├── submit/route.ts               # POST .../submit
│                   └── result/route.ts               # GET .../result
└── server/
    ├── validators/quiz.schemas.ts                    # Strict Zod contracts (.strict(), finite checks)
    ├── domain/health-assessment.engine.ts            # Pure deterministic calculation engine
    ├── repositories/quiz.repository.ts               # Prisma transactions & atomic SQL UPSERT
    ├── services/quiz.service.ts                      # Application service & state machine
    ├── serializers/assessment.serializer.ts          # Whitelist DTO & expiry-aware auth guard
    ├── errors/app-error.ts                           # Uniform domain error taxonomy
    └── http/route-utils.ts                           # JSON parsing, error envelope, Cookie policy
```

---

## 4. Database Schema & ER Diagram

```mermaid
erDiagram
    users ||--o| subscriptions : "has 1 subscription"
    users ||--o{ quiz_sessions : "starts 1..N sessions"
    users ||--o{ health_assessments : "owns 1..N assessments"
    users ||--o{ payment_events : "records 1..N payments"
    quiz_sessions ||--o{ quiz_step_responses : "stores step rows"
    quiz_sessions ||--o| health_assessments : "produces 1 assessment"
    quiz_sessions ||--o{ payment_events : "triggers payments"

    users {
        uuid id PK
        timestamptz created_at
        timestamptz updated_at
    }

    subscriptions {
        uuid id PK
        uuid user_id UK,FK
        SubscriptionStatus subscription_status "FREE | ACTIVE | EXPIRED | CANCELED"
        varchar plan_code
        timestamptz activated_at
        timestamptz expires_at
        timestamptz updated_at
    }

    quiz_sessions {
        uuid id PK
        uuid user_id FK
        varchar flow_version "e.g. v1"
        SessionStatus status "IN_PROGRESS | COMPLETED"
        varchar current_step
        int max_reached_step
        boolean assessment_stale
        timestamptz completed_at
    }

    quiz_step_responses {
        uuid id PK
        uuid session_id FK "UNIQUE(session_id, step_key)"
        varchar step_key "VarChar(64) for schema-free step extension"
        int step_order
        jsonb payload
        int revision
        timestamptz updated_at
    }

    health_assessments {
        uuid id PK
        uuid session_id UK,FK
        uuid user_id FK
        varchar algorithm_version
        jsonb input_snapshot
        decimal bmi "NUMERIC(5,1)"
        BmiCategory bmi_category
        int bmr
        int tdee
        int daily_calorie_target
        jsonb macros
        decimal weekly_rate_kg "NUMERIC(4,2)"
        int estimated_weeks
        date projected_goal_date
        jsonb projection_curve
        jsonb weekly_plan
        text summary_text
    }

    payment_events {
        uuid id PK
        uuid user_id FK
        uuid session_id FK
        varchar idempotency_key UK
        varchar provider
        varchar plan_code
        int amount_cents
        varchar currency
        PaymentStatus status
        jsonb raw_payload
        timestamptz created_at
    }
```

### Schema Design Highlights
- **Precision safety**: `bmi` (`DECIMAL(5,1)`), `weekly_rate_kg` (`DECIMAL(4,2)`), and `amount_cents` (`INTEGER`) avoid IEEE-754 floating-point drift.
- **Pragmatic extensibility**: Finite state machines use native PostgreSQL `ENUM`s, whereas `quiz_step_responses.step_key` uses `VARCHAR(64)` + `JSONB` so new quiz steps can be added without breaking table migrations.
- **Auditability & reproducibility**: `health_assessments` freezes `input_snapshot` and `algorithm_version`; `payment_events` enforces `UNIQUE(idempotency_key)` for safe webhook replays.

---

## 5. API Documentation

All error responses share one uniform envelope:
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid payload for step \"body_metrics\".",
    "details": {}
  }
}
```

| Method | Path | Purpose | Status Codes |
|---|---|---|---|
| `GET` | `/api/health` | Service + PostgreSQL liveness check | `200`, `503` |
| `POST` | `/api/v1/sessions` | Create anonymous user + `FREE` subscription + session; sets 30-day `HttpOnly` cookie | `201`, `400` |
| `GET` | `/api/v1/sessions/current` | Restore active session & saved steps from `HttpOnly` cookie | `200` |
| `DELETE` | `/api/v1/sessions/current` | Clear session cookie to start fresh | `200` |
| `GET` | `/api/v1/sessions/:sessionId` | Restore session progress explicitly by UUID | `200`, `400`, `404` |
| `PUT` | `/api/v1/sessions/:sessionId/steps/:stepKey` | Atomically save/update one step (`gender`, `goal`, `body_metrics`, `target_weight`, `activity_level`, `preferences`) | `200`, `400`, `404` |
| `POST` | `/api/v1/sessions/:sessionId/submit` | Cross-field validation + server-side health assessment computation & persistence | `200`, `400`, `404`, `422` |
| `GET` | `/api/v1/sessions/:sessionId/result` | Subscription-guarded assessment response (`PREVIEW` vs `FULL`) | `200`, `400`, `404`, `409` |
| `POST` | `/pay` (alias `/api/v1/pay`) | Idempotent mock payment callback; activates user `subscription_status = ACTIVE` | `200`, `400`, `404` |

---

## 6. Local Setup & Tencent Cloud Deployment

### Local Development
```bash
# 1. Start PostgreSQL 16
docker compose up -d db

# 2. Install dependencies & generate Prisma Client
npm install
npm run db:generate

# 3. Apply migrations & seed reviewer sessions
cp .env.example .env
npm run db:migrate
npm run db:seed

# 4. Run full automated test suite (unit + real PostgreSQL integration + E2E)
npm test

# 5. Start dev server
npm run dev
```

### Tencent Cloud One-Command Deployment (Docker Compose)
On a Tencent Cloud CVM / Lighthouse instance with Docker installed:
```bash
git clone https://github.com/yfff-maker/health-quiz.git
cd health-quiz

# HTTP public IP demo (default COOKIE_SECURE=false so browser cookie recovery works over HTTP)
# If behind HTTPS/Nginx, set COOKIE_SECURE=true
COOKIE_SECURE=false APP_PORT=3000 docker compose up -d --build
```
- Remember to allow TCP port `3000` (or `80`/`443` if proxied via Nginx) in Tencent Cloud Security Group / Firewall.
- The container entrypoint automatically runs `prisma migrate deploy` + `prisma/seed.ts` before starting Next.js standalone (`server.js`).

---

## 7. Automated Testing & Quality Assurance

Run the entire suite in one command:
```bash
npm test
```

GitHub Actions CI (`.github/workflows/ci.yml`) spins up a real `postgres:16-alpine` service container and runs:
`db:generate` → `db:migrate` → `db:seed` → `typecheck` → `lint` → `npm test` → `npm run build`.

### What Is Covered & Why

| Test Suite | Covered Scenarios | Why It Matters |
|---|---|---|
| **Unit: Health Assessment Engine** (`tests/unit/health-assessment.engine.test.ts`) | Exact WHO BMI thresholds, Mifflin-St Jeor BMR/TDEE, gender-specific calorie safety floors (`1200/1500/1350 kcal`), deterministic UTC date projection, inclusive min/max edges, `NaN`/`Infinity`/negative/missing fields, contradictory goals (`lose_weight` with `target >= current`), unsafe target BMI (`<16` / `>40`), >45% single-stage weight delta | Proves domain math is deterministic, clinically safe, and never returns nonsensical plans or crashes on dirty numbers. |
| **Unit: Validators & Whitelist Serializer** (`tests/unit/validators-and-serializer.test.ts`) | SQLi / non-UUID `sessionId`, unknown `stepKey`, `.strict()` mass-assignment defense (`subscriptionStatus: "ACTIVE"`), string-to-number coercion rejection, deep object-key walk proving zero protected fields leak in `FREE`/`EXPIRED` DTOs | Guarantees security boundaries hold even under crafted payloads or expired subscriptions. |
| **Integration & E2E (Real PostgreSQL)** (`tests/integration/quiz-flow.integration.test.ts`) | `HttpOnly` 30-day cookie recovery + explicit `sessionId` recovery, out-of-order steps (`maxReachedStep` non-regression), duplicate overwrites (`revision` tracking), **5-step parallel writes + 10-way concurrent writes to the same step**, malformed JSON / 409 early `/result` / 422 incomplete & contradictory submit, post-completion `assessmentStale` recalculation, forged query/header tampering resistance, `POST /pay` concurrent idempotent replay, full `PREVIEW → /pay → FULL` transition, expired subscription downgrade | Verifies the real database constraints, SQL `ON CONFLICT` atomicity, HTTP status semantics, and end-to-end monetization loop without mocking away database behavior. |

### What Is Intentionally Not Covered Yet & Why
1. **Real Payment Gateway Cryptographic Webhook Signatures** (e.g., Stripe HMAC / WeChat Pay RSA): Challenge scope specifies a mock `/pay` callback; `payment_events` already models `provider`, `idempotency_key`, and `raw_payload` so signature verification can be dropped in cleanly at the route boundary.
2. **Distributed Rate Limiting / Load Testing (k6)**: Single-node challenge deployment focuses on correctness and row-level concurrency safety; production rollout would add Redis token-bucket rate limiting in front of `/api/v1/sessions` and `/pay`.
3. **Full Account Auth (OAuth / Password / Email Verification)**: The spec explicitly favors frictionless anonymous `sessionId` / UserID recovery for funnel conversion; `users` is already modeled as a separate entity ready to bind `email` or OAuth identities later.

---

## 8. AI Collaboration & Engineering Reflection (AI 使用复盘)

### How AI Was Used Across the Lifecycle
1. **Database Modeling (Reverse-Engineering First)**: Instead of asking AI to immediately generate a backend, I had it walk through all 48 steps of BetterMe's live funnel and inspect the real Network requests to separate what BetterMe caches locally from what our backend must persist. I finalized the 6-table Prisma schema first and documented the project rules in `.github/copilot-instructions.md` so all subsequent generated code stayed consistent.
2. **Mock / Seed Comparison Data**: Used AI to generate an idempotent seed script (`prisma/seed.ts`) and Postman collection (`docs/postman_collection.json`) that pre-populate two identical-metric demo accounts (one `FREE`, one `ACTIVE`) on every startup for instant before/after payment comparison.
3. **Core Business Logic**: Agreed on strict Zod request/response schemas first, then collaborated with AI piece by piece on the Mifflin-St Jeor calculation engine, calorie safety floors, concurrency-safe step saving, and stale-assessment recalculation when answers are edited after submission.
4. **Test Cases & Edge-Case Discovery**: Explicitly guided AI beyond happy-path tests to cover negative/out-of-range inputs, invalid UUIDs, extra-field tampering, 10-way concurrent writes to the same step, repeated `/pay` callbacks, expired subscriptions, and zero-leakage checks against a real PostgreSQL 16 database (42 tests total).

### Two Real AI Proposals I Reviewed & Rejected (and Why)

1. **Rejected: Stopping Halfway Through Competitor Research & Omitting the `users` Table / Persistent Cookie Recovery**
   - *AI's initial proposal*: After checking only the first few screens of BetterMe, AI proposed a 5-table draft centered on `quiz_sessions` (with no standalone `users` table, tying subscriptions directly to a single form session) and relied mainly on `sessionId` in the URL for progress recovery.
   - *Why I rejected it*: I pushed AI to finish all 48 steps and capture the complete data flow. That showed BetterMe relies heavily on browser `localStorage` until the end (which we must NOT copy because this challenge tests true backend step persistence), and that subscriptions belong to a user rather than one form attempt. Furthermore, if a user closes the browser and reopens `/` directly, there is no `sessionId` in the URL.
   - *Final solution*: Upgraded to a clean 6-table schema with a dedicated `users` table, avoided `localStorage` for quiz answers completely, persisted every step as its own database row, and issued a 30-day `HttpOnly` cookie so closing and reopening `/` seamlessly restores server-side progress.

2. **Rejected: An Over-Engineered `±3 kg` Hard Limit on the "Maintain Weight" Goal**
   - *AI's initial proposal*: When writing the assessment validator, AI invented an extra rule not requested by the spec—blocking submission with an error whenever a user chose "maintain weight" with a target more than `±3 kg` from their current weight.
   - *Why I rejected it*: While testing the live deployed site end-to-end as a real user, I chose "maintain weight" with a mild recomposition target and got blocked on the final step. Re-checking the specification confirmed we should block truly invalid/unsafe inputs (negative/out-of-bounds metrics, unsafe target BMI, or contradictory lose/gain direction), not frustrate normal users right before the result page.
   - *Final solution*: Removed the arbitrary `±3 kg` restriction, kept clinically meaningful safety guardrails, updated the copy and unit tests, and re-verified the live funnel end-to-end.
