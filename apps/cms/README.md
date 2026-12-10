# `apps/cms` — Portfolio Studio

Private administrative web application for managing portfolio content drafts, media staging, appearance configuration, and publication workflows. M8.4 adds owner-only draft management for profile, site settings, navigation, social links, and contact links at `/settings` and `/navigation`; these use immutable optimistic-concurrency-checked saves and existing snapshot publication.

> **Current Status (M8.3 Complete; M8.4–M10 Remaining):** Owner-only CMS workspace featuring active Project, Experience, Skills/Skill Categories, Education, and Certifications management modules (listing, filtering, immutable draft editing via `save_content_draft_checked()` and `save_skill_category_draft_checked()`, versioned draft vs published category memberships, read-only certification media metadata preservation, revision history, private preview using `@shaijo-portfolio/portfolio-ui`, and trusted `publish-portfolio` snapshot workflows). Remaining M8 modules (Profile/Navigation/Settings and Archival workflows in `M8.4–M8.5`), M9 media/theme customization, and M10 hardening remain planned.

## Local Development & Review Services

Run all commands from the monorepo root (`shaijo-portfolio`):

```powershell
corepack pnpm install --frozen-lockfile
corepack pnpm db:start         # Starts local Supabase stack (API :54321, DB :54322, Studio :54323, Mailpit :54324)
corepack pnpm db:status        # Prints local API URL, anon key, DB URL, Studio URL, and Mailpit URL
corepack pnpm db:reset         # Applies 0001..0011 migrations and seeds supabase/seed.sql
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
- **Implemented Modules (`/projects`, `/experience`, `/skills`, `/education`, `/certifications`):**
  - Full draft CRUD, immutable `content_revisions` inspection, private owner-only preview (`/projects/:projectId/preview`, `/experience/:experienceId/preview`, `/skills/:skillId/preview`, `/skills/categories/:categoryId/preview`, `/education/:educationId/preview`, `/certifications/:certificationId/preview`), ordering (`draft_sort_order`), and confirmation-gated trusted publishing (`publish`, `unpublish`, `set_visibility`, `reconcile`).
  - **Experience (`/experience`, `/experience/new`, `/experience/:experienceId/edit`, `/experience/:experienceId/preview`):** Canonical `ExperienceItem` rules (`roleTitle`, `company`, `employmentType`, `location`, `startDate`, `endDate`, `isCurrent`, `periodLabel`, `summary`, repeatable `highlights` and `stack`, and display ordering).
  - **Skills & Skill Categories (`/skills`, `/skills/new`, `/skills/:skillId/edit`, `/skills/:skillId/preview`, `/skills/categories/new`, `/skills/categories/:categoryId/edit`, `/skills/categories/:categoryId/preview`):**
    - Individual `SkillItem` records store `{ name, proficiencyLabel? }` plus `sortOrder` via `save_content_draft_checked()`.
    - `SkillCategoryItem` records store `{ name, description }` plus ordered member `skill_item_id[]` links in immutable `public.skill_category_revision_skills` via `save_skill_category_draft_checked()`, keeping `public.skill_category_memberships` untouched until `publish-portfolio` invokes `publish_content_item()`. Historical category revisions display only the exact memberships captured for each revision.
    - Private draft previews render `SkillsSection` (`three-column` / `compact` layout toggle) via `@shaijo-portfolio/portfolio-ui`. Trusted publishing validates member skills (non-empty, published, enabled, non-archived) and guards against unpublishing/hiding a skill that is the sole remaining visible member of a published category.
  - **Education (`/education`, `/education/new`, `/education/:educationId/edit`, `/education/:educationId/preview`):** Canonical `EducationItem` rules (`degree`, `institution`, `fieldOfStudy?`, `location`, `startDate?`, `endDate?`, `periodLabel`, `details?`, `sortOrder`), search/filter/sort, immutable revision inspection, private preview via `@shaijo-portfolio/portfolio-ui` `EducationSection` (`split-card` / `stacked` layout toggle), and trusted snapshot publishing.
  - **Certifications (`/certifications`, `/certifications/new`, `/certifications/:certificationId/edit`, `/certifications/:certificationId/preview`):** Canonical `CertificationItem` rules (`title`, `issuer`, `issueDate?`, `displayDate`, `focus`, `credentialUrl?`, optional `media`, `sortOrder`), per-revision `content_revision_media` / inline media inspection shown strictly read-only with automatic preservation across draft saves (upload/promote/delete remain deferred to M9; staging media paths never leak in preview), private preview via `@shaijo-portfolio/portfolio-ui` `CertificationsSection` (`two-column` / `list` layout toggle), and trusted snapshot publishing.
- **Module Placeholders (`/media`, `/appearance`):** Clear read-only roadmap views documenting remaining planned milestones.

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
