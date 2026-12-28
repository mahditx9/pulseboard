# PulseBoard — Authentication milestone (Prisma ORM 8)

This is an **additive overlay**, not a replacement for your API directory. It was prepared from the earlier `api.zip` snapshot, so your latest `app.ts`, `server.ts`, and Vitest setup are deliberately **not overwritten**.

## 1. From monorepo root, install dependencies

```bash
cd ~/Desktop/pulseboard/pulseboard
pnpm --filter @pulseboard/api add zod argon2 jose express-rate-limit
```

If pnpm blocks the install script for `argon2`, inspect the prompt and approve the package's native build only if you trust the published package.

## 2. Copy new files into your existing API

Extract this ZIP, then from the directory containing `src/`, `tests/` and `README_AUTH_STEP.md`, run:

```bash
cp -R src/modules ~/Desktop/pulseboard/pulseboard/apps/api/src/
cp tests/auth.test.ts ~/Desktop/pulseboard/pulseboard/apps/api/tests/
```

**Do not copy a whole old `api/` directory over your project**. No existing files need to be replaced.

## 3. Add two imports / mounts to current `apps/api/src/app.ts`

At the top, after existing imports:

```ts
import { authRouter } from "./modules/auth/auth.route.js";
import { authErrorHandler } from "./modules/auth/auth.error-handler.js";
```

After `express.json()` and before the final error handler:

```ts
app.use("/api/auth", authRouter);
```

At the **very end**, after all other routes, add:

```ts
app.use(authErrorHandler);
```

Keep your existing `/health` and `/health/db` routes intact.

## 4. Add JWT_SECRET to BOTH environments

In each of `apps/api/.env` and `apps/api/.env.test` add `JWT_SECRET=<base64 secret>` using a distinct 32-byte random secret for each environment.

Generate a secret for an environment using:

```bash
openssl rand -base64 32
```

Copy each output into its respective env file. Do not publish the secret or commit either env file. Do not put the live secret in test config; never switch the test DB from `pulseboard_test`.

## 5. Verify

```bash
cd ~/Desktop/pulseboard/pulseboard
pnpm --filter @pulseboard/api typecheck
pnpm test:api
pnpm dev:api
```

Request examples:

```bash
curl -i -X POST http://localhost:4000/api/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"name":"Test User","email":"test@example.com","password":"ExamplePassword#2026"}'

curl -i -X POST http://localhost:4000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"test@example.com","password":"ExamplePassword#2026"}'
```

Expected: register 201 with `user` but no `passwordHash`; login 200 with `accessToken`; invalid input 400; duplicate 409; incorrect credentials 401.

## Architectural decisions

- Prisma 8 ORM API: `db.orm.public.User.select(...).whereUnique({email}).first()` and `.create(...)`.
- Existing `User` table already has `id`, `email`, `name`, `passwordHash`; **no migration** necessary.
- `AuthService` takes a `UserRepository` interface (manual dependency injection).
- Argon2id hashes passwords; OWASP recommended minimum of 19 MiB memory / 2 iterations / parallelism 1.
- A UNIQUE constraint on `User.email` is authoritative; duplicate race error is mapped from PostgreSQL SQLSTATE 23505.
- JWT is short-lived HS256 (`15m`) with explicit issuer and audience. Refresh token/session persistence, authenticated `/me`, CSRF/cookies, verification, lockout, and production deployment are future milestones.
- `express-rate-limit` here uses per-process memory; for multi-instance hosting use a shared rate-limit store. A generic 401 does not disclose which login input was wrong.

**Caveat:** package dependencies and the user's latest local source were not available for live execution here. After installation, `typecheck` + integration tests on your local `pulseboard_test` are the source of truth. If a Prisma 8 RC-specific type error appears, keep your existing Prisma setup unchanged and inspect that exact error.
