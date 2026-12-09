# `apps/cms` — Portfolio Studio

Private administrative web application for managing portfolio content drafts, media staging, appearance configuration, and publication workflows.

> **Current Status (M6.2):** Independent CMS foundation with browser-safe Supabase client configuration (`env.ts` + `supabaseClient.ts`) and repeatable local Auth seed accounts. Login UI, session context, protected routes, and dashboard views follow in M6.3–M6.4.

## Local Development

Run all commands from the monorepo root (`shaijo-portfolio`):

```powershell
corepack pnpm install --frozen-lockfile
corepack pnpm db:start       # Starts local Supabase stack (PostgreSQL, Auth, Storage)
corepack pnpm db:status      # Prints local API URL and anon key
corepack pnpm db:reset       # Applies 0001..0007 migrations and seeds supabase/seed.sql
corepack pnpm dev:cms        # Starts Vite dev server on port 5174
corepack pnpm test:cms       # Runs Vitest unit and component tests
corepack pnpm typecheck:cms  # Runs strict TypeScript checks (tsc -b)
corepack pnpm build:cms      # Builds production assets to apps/cms/dist
corepack pnpm preview:cms    # Previews the built CMS bundle on port 5174
```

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
