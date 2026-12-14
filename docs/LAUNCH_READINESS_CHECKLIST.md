# QUESTRA — Launch Readiness Checklist

## Implemented & Locally Verified
- [x] Monorepo (`apps/web`, `apps/api`, `packages/shared`) with TypeScript, ESLint, and Vite production build.
- [x] PostgreSQL 16 + Prisma 6.19.3 with 12 applied migrations and `snake_case` schema.
- [x] Better Auth 1.7.30 session authentication, email verification flow, and `Origin` CSRF protection.
- [x] Six-role authorization model with resource-scoped company and judge policies.
- [x] Public, Participant, Company, Judge, and Platform Admin workspaces in `apps/web`.
- [x] Vercel (`apps/web/vercel.json`) and Railway (`apps/api/railway.json`) deployment manifests.
- [x] Automated Vitest (10 tests) and Playwright E2E (17 tests) suites against `questra_e2e`.

## Requires Owner Credentials / External Provisioning
- [ ] **Managed PostgreSQL:** Provision production database and configure `questra_migrator`, `questra_app`, `questra_maintenance` roles.
- [ ] **Redis & BullMQ:** Provision Redis instance and run `apps/api/src/worker.ts` for distributed rate limiting and retention jobs (90-day IP erasure, 30-day session cleanup, 7-day export cleanup).
- [ ] **Resend:** Configure `RESEND_API_KEY` and verified `EMAIL_FROM` domain for production email delivery.
- [ ] **Cloudflare R2:** Provision private R2 bucket and credentials for presigned file uploads/downloads.
- [ ] **Razorpay:** Deferred for MVP (manual payout tracking is active).

## Requires Legal / Business Review
- [ ] Terms of Service and Privacy Policy drafted and reviewed by qualified legal counsel (including applicable Indian law / DPDP Act compliance).
- [ ] Official competition rules, eligibility, judging, prize, and cancellation disclosures published.
- [ ] Support contact email and SLA published.
