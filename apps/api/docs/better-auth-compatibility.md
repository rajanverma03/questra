# Better Auth & Prisma Compatibility Verification

- **Better Auth Version:** `1.7.30` (exact pinned)
- **Prisma CLI & Client Version:** `6.19.3` (exact pinned)
- **Verified Date:** 2026-12-14

## Verified Imports & Signatures

```ts
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { toNodeHandler, fromNodeHeaders } from "better-auth/node";
```

### Prisma Adapter
```ts
const auth = betterAuth({
  database: prismaAdapter(prisma, {
    provider: "postgresql",
  }),
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  trustedOrigins: [env.APP_URL],
});
```

### Express Integration & Middleware Ordering
1. `requestIdMiddleware`
2. `pinoHttp({ logger })`
3. `helmet()`
4. `cors({ origin: env.APP_URL, credentials: true })`
5. **Mount Better Auth BEFORE `express.json()`**:
   ```ts
   app.all("/api/auth/*splat", toNodeHandler(auth));
   ```
   *(Express 5 / Express 4 wildcard: verify exact route pattern with Express 4.21.2 — `app.all("/api/auth/*", toNodeHandler(auth))`)*
6. `express.json()`
7. `app.use("/api/v1", v1Router)`

## Schema Generation (Deferred to Stage 2)
When ready in Stage 2, generate Better Auth's Prisma models without applying migrations yet:
```zsh
pnpm --filter @questra/api exec better-auth generate
```
Then apply `@@map("snake_case_table")` and `@map("snake_case_column")` mappings to match QUESTRA's permanent PostgreSQL naming convention before running `prisma migrate dev`.

## Unresolved Compatibility Notes
- No unresolved API issues found; `better-auth@1.7.30` exports `betterAuth`, `prismaAdapter`, `toNodeHandler`, and `fromNodeHeaders` as expected.
