# `apps/cms` — Portfolio Studio

Private administrative web application for managing portfolio content drafts, media staging, appearance configuration, and publication workflows.

> **Current Status (M6.3):** Independent CMS application with owner sign-in, session restoration, password recovery, backend `portfolio_admins` authorization checks, sign-out, and protected routing. Dashboard overview queries and editing modules are deferred to M6.4 and M7–M9.

## Local Development

Run all commands from the monorepo root (`shaijo-portfolio`):

```powershell
corepack pnpm install --frozen-lockfile
corepack pnpm db:start       # Starts local Supabase stack (PostgreSQL, Auth, Storage, Mailpit)
corepack pnpm db:status      # Prints local API URL, anon key, and Mailpit URL (http://127.0.0.1:54324)
corepack pnpm db:reset       # Applies 0001..0007 migrations and seeds supabase/seed.sql
corepack pnpm dev:cms        # Starts Vite dev server on port 5174
corepack pnpm test:cms       # Runs Vitest unit and integration tests
corepack pnpm typecheck:cms  # Runs strict TypeScript checks (tsc -b)
corepack pnpm build:cms      # Builds production assets to apps/cms/dist
corepack pnpm preview:cms    # Previews the built CMS bundle on port 5174
```

## Authentication, Session Handling & Owner Authorization

An authenticated Supabase session alone does **not** grant CMS access:

1. **Sign-in (`/login`):** Uses browser-safe `supabase.auth.signInWithPassword()` with public signup disabled (`enable_signup = false` in `supabase/config.jsonc` and no sign-up UI).
2. **Backend Allowlist Check (`public.portfolio_admins`):** Whenever an initial session is restored or a user signs in, `AuthContext` asynchronously queries `public.portfolio_admins` selecting `user_id` for the active user UUID outside the `onAuthStateChange` callback:
   - **1 matching row:** Transitions to `authorized_owner` and permits protected routes (`/`).
   - **0 rows (non-owner):** Transitions to `unauthorized_non_owner` and renders `/unauthorized` (`UnauthorizedPage`) with sign-out controls and zero CMS queries.
   - **Database/network error:** Fails closed into a recoverable error state with retry and sign-out actions.
3. **Session Refresh & Sign-Out:** Background `TOKEN_REFRESHED` events keep active owner sessions mounted without UI flicker; `SIGNED_OUT` or intentional sign-out immediately clears protected in-memory state and cancels stale in-flight owner checks via monotonic request-generation tracking.
4. **Password Recovery (`/auth/recovery`):** Initiated from `/login` via `resetPasswordForEmail(..., { redirectTo: '${origin}/auth/recovery' })`. Locally, recovery emails are captured by Supabase Mailpit (`http://127.0.0.1:54324`). After `updateUser({ password })` succeeds during a `PASSWORD_RECOVERY` session, the user still passes through the standard `portfolio_admins` check—so recovering a non-owner password still results in the restricted state.

## Browser-Safe Supabase Environment Variables

Create an untracked local file `apps/cms/.env.local` (starting from `apps/cms/.env.example`) using values from `corepack pnpm db:status`:

```dotenv
VITE_SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_ANON_KEY=<LOCAL_ANON_OR_PUBLISHABLE_KEY>
```

Security rules enforced by `apps/cms/src/lib/env.ts`:

- Hosted URLs must use `https:`; `http:` is permitted only for `localhost` / `127.0.0.1`.
- **Never** configure `SUPABASE_SERVICE_ROLE_KEY`, `VITE_SERVICE_ROLE_KEY`, or `sb_secret_*` keys in Vite browser variables—`parseCmsEnv` rejects them.
- **Never** commit `.env` or `.env.local` files.
- `apps/portfolio` remains independent of Supabase at runtime (`@supabase/supabase-js` and `VITE_SUPABASE_*` belong strictly outside `apps/portfolio`).

## Local-Only Synthetic Auth Test Accounts

Running `corepack pnpm db:reset` provisions two local-only synthetic `.test` accounts in `auth.users` and `auth.identities` (with `enable_signup = false` preserved):

- **Portfolio Owner (in `public.portfolio_admins`):** `owner.dev@portfolio.test` (`00000000-0000-4000-a000-000000000001`)
- **Non-Owner Authenticated User (excluded from `public.portfolio_admins`):** `nonowner.dev@portfolio.test` (`00000000-0000-4000-a000-000000000002`)

For local-only testing, inspect or customize the synthetic test password configured in `supabase/seed.sql` (never echo test credentials into logs or CI output). **Warning:** These local seed credentials are strictly synthetic development fixtures and must **never** be provisioned or reused in hosted staging or production environments.
