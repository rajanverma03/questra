# QUESTRA by Business Labs

**Build. Compete. Get Recognized.**

QUESTRA is a full-stack, role-based competition platform where verified companies host technical and business challenges, participants compete for free, independent judges evaluate submissions against weighted rubrics, and platform administrators oversee governance and recognition.

## What QUESTRA Does
- **For Participants (Always Free):** Discover published competitions, register individually or in teams, submit versioned work before deadlines, view published results and anonymous evaluation feedback, submit appeals, and track prizes/payouts.
- **For Companies:** Create and verify company profiles, invite team members (Owners & Managers), create/edit/publish competitions, assign judges with conflict-of-interest (COI) checks, view submissions only after deadlines, prepare/approve results, and manage prizes and manual payouts.
- **For Judges:** Access only assigned competitions and eligible submissions, score against published weighted criteria, save drafts, submit/lock immutable evaluations, and keep private judge notes separate from participant-visible feedback.
- **For Platform & Super Admins:** Review company verifications, oversee ownership recovery, publish/retract approved results, assign independent appeal reviewers, moderate reports/support tickets, and execute approved competition cancellations.

## Role & Access Model
QUESTRA enforces six distinct roles with resource-scoped authorization:
1. **Super Admin** — Platform-wide governance, role management, ownership recovery approval.
2. **Platform Admin** — Verification review, result publication/retraction, moderation, cancellation execution.
3. **Company Owner** — Full company & competition management, member invitations, result approval, payout authorization.
4. **Company Manager** — Scoped competition, judge, and criteria management.
5. **Judge** — Competition-assigned evaluation and scoring.
6. **Participant** — Default capability for verified users; free competition participation.

## Tech Stack
- **Frontend:** React, TypeScript, Vite, Tailwind CSS, React Router
- **Backend:** Node.js, Express.js, TypeScript, Pino
- **Database:** PostgreSQL, Prisma ORM (`snake_case` schema & migrations)
- **Authentication:** Better Auth (cookie-based sessions, email verification, CSRF `Origin` protection)
- **Testing:** Vitest, Testing Library, Playwright E2E

## Monorepo Structure
- `apps/web` — React + Vite frontend
- `apps/api` — Express.js API, Prisma schema & migrations
- `packages/shared` — Shared types and utilities
- `docs/` — Architecture, role matrix, launch checklist, and production runbook

## Local Development
1. Copy `.env.example` to `.env` and configure `DATABASE_URL` and `BETTER_AUTH_SECRET`.
2. Install dependencies:
   ```bash
   pnpm install
   ```
3. Run database migrations:
   ```bash
   pnpm --filter @questra/api exec prisma migrate deploy
   ```
4. Start the API and Web servers:
   ```bash
   pnpm --filter @questra/api dev &
   pnpm --filter @questra/web dev
   ```
   - Frontend: `http://localhost:5173`
   - API Health: `http://localhost:4000/api/v1/health`

## Verification
```bash
pnpm typecheck
pnpm lint
pnpm build
pnpm --filter @questra/web test
pnpm --filter @questra/web test:e2e
```
