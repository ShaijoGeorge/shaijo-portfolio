# `apps/cms` — Portfolio Studio

Private administrative web application for managing portfolio content drafts, media staging, appearance configuration, and publication workflows.

> **Current Status (M8.1 Complete; M8.2–M10 Remaining):** Owner-only CMS workspace featuring active Project and Experience management modules (listing, filtering, immutable draft editing via `save_content_draft_checked()`, revision history, private preview using `@shaijo-portfolio/portfolio-ui`, and trusted `publish-portfolio` snapshot workflows). Remaining M8 modules (Skills, Education, Certifications, Navigation/Settings, and Archival workflows), M9 media/theme customization, and M10 hardening are still planned.

## Local Development & Review Services

Run all commands from the monorepo root (`shaijo-portfolio`):

```powershell
corepack pnpm install --frozen-lockfile
corepack pnpm db:start         # Starts local Supabase stack (API :54321, DB :54322, Studio :54323, Mailpit :54324)
corepack pnpm db:status        # Prints local API URL, anon key, DB URL, Studio URL, and Mailpit URL
corepack pnpm db:reset         # Applies 0001..0010 migrations and seeds supabase/seed.sql
corepack pnpm exec supabase functions serve --no-verify-jwt # Serves local Edge Functions (:54321/functions/v1)
corepack pnpm dev:portfolio    # Starts public portfolio dev server (http://localhost:5173)
corepack pnpm dev:cms          # Starts CMS dev server on port 5174 (http://localhost:5174)
corepack pnpm test:cms         # Runs CMS Vitest unit and integration tests
corepack pnpm typecheck:cms    # Runs strict TypeScript checks (tsc -b)
corepack pnpm build:cms        # Builds production assets to apps/cms/dist
corepack pnpm preview:cms      # Previews the built CMS bundle on port 5174
```

- **Supabase Studio:** Open `http://127.0.0.1:54323` while the local stack is running to inspect tables (`content_items`, `content_revisions`, `content_audit_events`, `media_assets`, `portfolio_admins`), run SQL Editor verification queries, and browse Auth users / Storage buckets.
- **Mailpit:** Open `http://127.0.0.1:54324` to inspect local password-recovery emails.

## M6.4 Read-Only Dashboard Overview & Module Navigation

All dashboard routes (`/`, `/projects`, `/experience`, `/skills`, `/education`, `/certifications`, `/media`, `/appearance`, `/navigation`, `/settings`) remain wrapped in `RequireOwnerRoute` and render **only** after `portfolio_admins` verification succeeds (`authorized_owner`):

- **Dashboard Overview (`/`):**
  - **Content Lifecycle Summary:** Totals across `Total Items`, `Published & Enabled` (in sync vs pending draft), `Pending Draft Changes` (detecting differing revisions, slugs, sort orders, or visibility), `Draft Only`, `Published (Disabled)`, and `Archived`.
  - **Content Type Breakdown:** Explicit counts across all 13 verified database `content_type` values (`profile`, `project`, `experience`, `skill_category`, `skill`, `education`, `certification`, `article`, `navigation_item`, `social_link`, `contact_link`, `site_settings`, `section_configuration`).
  - **Media Library Overview:** Totals and byte size across `public`, `staged`, `archived`, and `pending_deletion` without exposing private Storage object paths.
  - **Recent Activity (max 10):** Safe human-readable summary of recent `content_audit_events` and `content_revisions` without exposing raw JSON payloads (`event_details`, `payload`) or actor UUIDs.
  - **Session & Read Status:** Confirms active owner identity and latest query load time (without claiming external backend health checks beyond query state).
- **Implemented Modules (`/projects`, `/experience`):** Full draft CRUD, immutable `content_revisions` inspection, private owner-only preview (`/projects/:projectId/preview`, `/experience/:experienceId/preview`), ordering (`draft_sort_order`), and confirmation-gated trusted publishing (`publish`, `unpublish`, `set_visibility`, `reconcile`). Supported Experience fields follow canonical `ExperienceItem` rules (`roleTitle`, `company`, `employmentType`, `location`, `startDate`, `endDate`, `isCurrent`, `periodLabel`, `summary`, repeatable `highlights` and `stack`, and display ordering).
- **Module Placeholders (`/skills`..`/settings`):** Clear read-only roadmap views documenting remaining planned milestones (`M8.2–M8.5`, `M9`) without fake edit/upload/publish controls.

## Authentication, Session Handling & Owner Authorization

1. **Sign-in (`/login`):** Uses browser-safe `supabase.auth.signInWithPassword()` with public signup disabled (`enable_signup = false`).
2. **Backend Allowlist Check (`public.portfolio_admins`):** Queries `portfolio_admins` selecting `user_id` outside `onAuthStateChange`. Non-owners receive `0` rows under RLS and are restricted to `/unauthorized` with zero dashboard queries executed.
3. **Password Recovery (`/auth/recovery`):** Sends reset links to `${origin}/auth/recovery`; post-recovery sessions still re-verify against `portfolio_admins`.

## Browser-Safe Supabase Environment Variables

Create an untracked local file `apps/cms/.env.local` (starting from `apps/cms/.env.example`) using values from `corepack pnpm db:status`:

```dotenv
VITE_SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_ANON_KEY=<LOCAL_ANON_OR_PUBLISHABLE_KEY>
```

Security rules enforced by `apps/cms/src/lib/env.ts`:

- Hosted URLs must use `https:`; `http:` is permitted only for `localhost` / `127.0.0.1`.
- **Never** configure `SUPABASE_SERVICE_ROLE_KEY`, `VITE_SERVICE_ROLE_KEY`, or `sb_secret_*` keys in Vite browser variables.
- **Never** commit `.env` or `.env.local` files.
- `apps/portfolio` remains independent of Supabase at runtime (`@supabase/supabase-js` and `VITE_SUPABASE_*` belong strictly outside `apps/portfolio`).

## Local-Only Synthetic Auth Test Accounts

Running `corepack pnpm db:reset` provisions two local-only synthetic `.test` accounts in `auth.users` and `auth.identities`:

- **Portfolio Owner (in `public.portfolio_admins`):** `owner.dev@portfolio.test` (`00000000-0000-4000-a000-000000000001`)
- **Non-Owner Authenticated User (excluded from `public.portfolio_admins`):** `nonowner.dev@portfolio.test` (`00000000-0000-4000-a000-000000000002`)

For local-only testing, inspect the synthetic password in `supabase/seed.sql` (never echo credentials into logs or CI output). Never reuse these synthetic fixtures in hosted staging or production.
