# QUESTRA by Business Labs

**Build. Compete. Get Recognized.**

QUESTRA is a production-oriented competition platform built as a TypeScript monorepo (`apps/web`, `apps/api`, `packages/shared`) with PostgreSQL, Prisma ORM, and Better Auth.

## Tech Stack
- **Frontend:** React, TypeScript, Vite, Tailwind CSS, React Router
- **Backend:** Node.js, Express.js, TypeScript, Pino
- **Database:** PostgreSQL, Prisma ORM (`snake_case` schema)
- **Authentication:** Better Auth (cookie-based sessions, CSRF `Origin` protection)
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
