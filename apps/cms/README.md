# `apps/cms` — Portfolio Studio

Private administrative web application for managing portfolio content drafts, media staging, appearance configuration, and publication workflows.

> **Current Status (M6.1):** Independent application foundation only. Supabase Auth sign-in, session protection, and owner dashboard features are scheduled in M6.2–M6.4.

## Local Development

Run all commands from the monorepo root (`shaijo-portfolio`):

```powershell
corepack pnpm install --frozen-lockfile
corepack pnpm dev:cms        # Starts Vite dev server at http://127.0.0.1:5174
corepack pnpm test:cms       # Runs Vitest component and unit tests
corepack pnpm typecheck:cms  # Runs strict TypeScript checks (tsc -b)
corepack pnpm build:cms      # Builds production assets to apps/cms/dist
corepack pnpm preview:cms    # Previews the built CMS bundle on port 5174
```

## Environment Variables

`apps/cms/.env.example` defines placeholder names (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) reserved for M6.2 Supabase client wiring:

- Do **not** add `SUPABASE_SERVICE_ROLE_KEY` or any privileged server credentials to `apps/cms`.
- Do **not** commit local `.env` files.
- `apps/portfolio` remains independent of runtime Supabase configuration.
