# QUESTRA — Incremental MVP-First Development Roadmap

## 1. MVP Baseline (Ready & Runnable Locally)
- **Public:** Landing page (`/`), Competition discovery (`/competitions`), Competition detail (`/competitions/:id`), How It Works (`/how-it-works`).
- **Auth:** Better Auth sign-up, dev-logged email verification, sign-in, session persistence, sign-out (`/api/auth/*`).
- **Six-Role RBAC:** `SUPER_ADMIN`, `PLATFORM_ADMIN`, `COMPANY_OWNER`, `COMPANY_MANAGER`, `JUDGE`, `PARTICIPANT`.
- **Company:** Company creation, verification submission, competition draft creation & publishing.
- **Participant:** Solo registration, submission creation/versioning, support tickets.

## 2. Implemented & Verified
- Core identity, organization, file registry, audit log, and 12 Prisma migrations.
- CSRF `Origin` protection, cross-company/cross-user isolation, and Vitest (10/10) + Playwright E2E (19/19) + Backend Stage 7b–10 (6/6) suites.

## 3. Upcoming Feature Increments (Build → Run → Test → Fix → Accept)
1. **Increment 1:** Team registration, invitations, and team submission UI polish.
2. **Increment 2:** Judge evaluation UI end-to-end polish (criteria weights, draft/lock).
3. **Increment 3:** Results preparation, Owner approval, Admin publication, and participant feedback UI.
4. **Increment 4:** Prizes, winner allocation, and manual payout tracking UI.
5. **Increment 5:** Governance (appeals, moderation reports, cancellations, ownership recovery).

## 4. Deferred Production Integrations
- **Managed PostgreSQL** (production roles & provisioning)
- **Redis & BullMQ** (distributed rate limiting & retention workers)
- **Resend** (production email delivery)
- **Cloudflare R2** (private presigned uploads/downloads)
- **Razorpay** (automated payouts; manual payouts remain MVP)
