# QUESTRA — Production Integration Backlog

## 1. Managed PostgreSQL
- **Existing:** Prisma 6.19.3 schema, 12 migrations, `prisma migrate deploy` in `apps/api/railway.json`.
- **Not Implemented:** Production DB provisioning and role creation (`questra_migrator`, `questra_app`, `questra_maintenance`).
- **Owner Actions:** Select managed PostgreSQL 16+ provider, provision DB, run `docs/PRODUCTION_RUNBOOK.md` role SQL, set `DATABASE_URL` in Railway.

## 2. Redis & BullMQ
- **Existing:** `apps/api/src/worker.ts` entrypoint stub; `REDIS_URL` optional env var.
- **Not Implemented:** `ioredis` / `bullmq` packages, distributed rate limiter store, scheduled retention jobs (90-day IP erasure, 30-day session cleanup, 7-day export cleanup), async notification queue.
- **Code Work & Acceptance:** Install `bullmq` + `ioredis`, wire idempotent repeatable jobs, add Redis-backed rate-limit store, test job retry/idempotency.

## 3. Resend (Email Delivery)
- **Existing:** Better Auth dev verification-link logging in `apps/api/src/lib/auth.ts`.
- **Not Implemented:** `resend` SDK integration, transactional templates (verification, invitations, judging, results, payouts).
- **Owner Actions & Acceptance:** Provision `RESEND_API_KEY` and verified `EMAIL_FROM` domain; verify delivery & startup failure when misconfigured in `NODE_ENV=production`.

## 4. Cloudflare R2 (Private Object Storage)
- **Existing:** `StoredFile` Prisma model with `PENDING_UPLOAD`, `READY`, `QUARANTINED`, `PENDING_DELETION`, `DELETED` lifecycle and company-ownership CHECK constraints.
- **Not Implemented:** `@aws-sdk/client-s3` / `@aws-sdk/s3-request-presigner` integration, presigned upload/download endpoints, content-type/size validation.
- **Security & Acceptance:** Private bucket only; authorization-checked presigned URLs; test cross-user and pre-deadline download rejection.

## 5. Razorpay (Deferred for MVP)
- **Existing:** Manual payout tracking (`CompetitionPrize`, `WinnerPrizeAllocation`, `Payout`) implemented and verified.
- **Status:** Intentionally deferred per PRD; manual payouts remain the MVP approach.
