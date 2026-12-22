# Health Quiz Funnel — Project Copilot Instructions

## Project Goal
Production-grade backend architecture + high-conversion frontend for a Health Assessment Quiz Funnel (BetterMe-inspired), built for the Arkon Tech Full-Stack Challenge.

## Architecture & Layering Rules
All backend logic lives under `src/server/` and must stay decoupled from Next.js Route Handlers so services can be unit- and integration-tested directly:
1. `src/server/validators/` — Zod schemas (strict mode, single source of truth for request & domain types). Reject unknown fields (`.strict()`), `NaN`, `Infinity`, implicit numeric coercion from strings, and out-of-range inputs.
2. `src/server/domain/` — Pure, deterministic business logic (`HealthAssessmentEngine`). Never call `new Date()` directly inside calculation functions; accept an explicit `referenceDate: Date` parameter.
3. `src/server/repositories/` — Prisma database access & transactions. Step writes must use atomic `UPSERT` on `UNIQUE(session_id, step_key)` to prevent lost updates under concurrent/out-of-order requests.
4. `src/server/services/` — Orchestrates validators, domain engine, and repositories. Enforces state machine invariants (`assessment_stale`, subscription guard).
5. `src/server/serializers/` — **Whitelist-only** response DTO builders. Non-members (`subscription_status !== 'ACTIVE'` or expired) must have protected fields physically omitted from JSON (never set to `null` or masked only on the client).
6. `src/server/http/` — Thin Next.js route helpers: JSON parsing, uniform error envelope `{ error: { code, message, details? } }`, and Cookie management (`HttpOnly`, `SameSite=Lax`, `Secure` driven by HTTPS / `COOKIE_SECURE` env so Tencent Cloud HTTP IP demos work reliably).

## Database Modeling Rules (PostgreSQL + Prisma)
- 6 core tables: `users`, `subscriptions`, `quiz_sessions`, `quiz_step_responses`, `health_assessments`, `payment_events`.
- Monetary amounts use integer cents (`amount_cents`) + `currency`; body metrics & BMI use PostgreSQL `Decimal` (`NUMERIC`) to avoid float drift.
- Finite state machines use native Postgres Enums; extensible `step_key` uses `VarChar(64)` + `JSONB` payload so adding quiz steps requires zero schema migrations.

## Testing Standards
- `npm test` must run all automated tests in one command (unit + real PostgreSQL integration + auth leakage + `/pay` E2E).
- Integration tests must run against a real PostgreSQL database (no mocked Prisma for concurrency/upsert/transaction verification).
- Never trust client-supplied subscription flags; explicitly test tampering (`?subscription_status=ACTIVE`, forged headers) and deep-key absence of protected fields.

## Frontend & Animation Standards
- Never use `localStorage` to fake quiz answer recovery; always hydrate progress from backend `GET /api/v1/sessions/current` or `GET /api/v1/sessions/:sessionId`.
- All UI animations must coordinate smooth enter/exit transitions with ease-in-out curves (`cubic-bezier(0.22, 1, 0.36, 1)`) and rhythmically staggered grouped elements (option cards, metric cards).
