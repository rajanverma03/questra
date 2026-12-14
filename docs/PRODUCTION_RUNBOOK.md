# QUESTRA — Production Readiness & Deployment Runbook

## 1. Deployment Architecture
- **Frontend (`apps/web`):** Vercel (`apps/web/vercel.json`) — SPA routing + security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`).
- **API (`apps/api`):** Railway (`apps/api/railway.json`) — runs `prisma migrate deploy` on boot, starts `node apps/api/dist/server.js`, healthcheck at `/api/v1/health`.
- **Database:** Managed PostgreSQL 16+ (provider to be selected). Never use `prisma db push` in production.

## 2. Environment Separation
- **Development:** `.env` -> `questra_dev`
- **E2E Testing:** `.env.e2e` -> `questra_e2e`
- **Production:** Platform-injected secrets (Vercel & Railway). Required keys:
  - `NODE_ENV=production`
  - `DATABASE_URL` (pooled or direct with SSL)
  - `BETTER_AUTH_SECRET` (32+ byte random secret)
  - `BETTER_AUTH_URL` (public API URL)
  - `APP_URL` (exact Vercel frontend origin for CORS & CSRF)
  - `TRUST_PROXY=1`

## 3. PostgreSQL Roles & Backup Strategy
- **Roles:**
  - `questra_migrator`: Owns schema, runs `prisma migrate deploy` only.
  - `questra_app`: Least-privilege DML (`SELECT, INSERT, UPDATE, DELETE`) on application tables; no `TRUNCATE`/`DROP`.
  - `questra_maintenance`: Scoped to retention cleanup (expired sessions > 30 days, audit IP erasure > 90 days).
- **Backups:** Daily automated snapshots + point-in-time recovery (PITR); monthly restore drill into an isolated staging database.
- **Rollback:** Fix-forward migrations only; never rewrite applied migrations.

## 4. Deferred Infrastructure Integrations (Pre-Launch Checklist)
- **Redis & BullMQ (`apps/api/src/worker.ts`):** Distributed rate limiting, 30-day expired session cleanup, 90-day audit IP erasure, 7-day export cleanup, async notifications.
- **Resend:** Production email verification, company/team invitations, judging & payout notifications.
- **Cloudflare R2:** Private bucket with authorization-checked presigned upload/download URLs (`StoredFile` lifecycle).
- **Razorpay:** Manual payout execution remains active for MVP; automated payouts and verified webhooks deferred until pricing/compliance sign-off.
