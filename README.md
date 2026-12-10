# shaijo-portfolio

Monorepo for Shaijo George's portfolio platform, containing an independent public portfolio (`apps/portfolio`), a private owner CMS (`apps/cms`), and a local Supabase PostgreSQL/Auth/Storage foundation (`supabase/`).

## Overview & Status

- **`apps/portfolio` (Implemented — M4 + M7.6 Snapshot Build Complete):** Standalone static public portfolio application consuming validated SHA-256-verified snapshots from Supabase Storage at build time (fail-closed in production, zero runtime Supabase SDK), featuring Hero, Selected Projects with category filters & `/projects/:slug` case studies, validated slug redirects (`<Navigate replace />`), Experience, About, Skills, Education, Certifications, Contact, generated A4 print/PDF CV fallback, dynamic SEO metadata, and `vercel.json` SPA routing.
- **`supabase/` (Implemented — M5 + M7.2/M7.4/M7.5 + M8.2 Complete):** Local Supabase CLI configuration (`supabase/config.jsonc`) with PostgreSQL 17 migrations `0001`–`0011` (`portfolio-snapshots`, draft optimistic concurrency, `portfolio_publish_state` lock coordination, versioned `skill_category_revision_skills` memberships & `save_skill_category_draft_checked`), `publish-portfolio` Edge Function (`supabase/functions/publish-portfolio/`, validating `project`, `experience`, `skill`, `skill_category`, `education`, and `certification` before publishing), synthetic seed fixtures (`supabase/seed.sql`), and pgTAP verification suites (`supabase/tests/01`–`07`).
- **`apps/cms` (Implemented — M6 + M7 + M8.1–M8.3 Complete):** Private owner CMS ("Portfolio Studio") featuring owner authentication and password recovery, `portfolio_admins` RLS verification, read-only overview dashboard, Project management & publishing (`M7`), Experience management (`M8.1`), Skills & Skill Categories management (`M8.2`), and Education & Certifications management (`M8.3`: listing, search/filtering/sorting, immutable revision inspection, draft editing with optimistic concurrency, read-only certification media metadata/link preservation, private `@shaijo-portfolio/portfolio-ui` preview, and trusted snapshot publishing). Remaining M8 modules (`M8.4–M8.5`: Profile/Settings/Navigation, archival), M9 media/themes, and M10 production hardening remain planned.
- **`packages/` (M7.1–M8.3 — Active Shared Packages):**
  - `@shaijo-portfolio/content-schema` (`packages/content-schema`) — zero-dependency canonical TypeScript schema types, `validatePortfolioData()`, `validateProjectItem()`, `validateExperienceItem()`, `validateSkillItem()`, `validateSkillCategoryItem()`, `validateEducationItem()`, `validateCertificationItem()`, `assemblePublishedPortfolio()`, `serializePublishedSnapshot()`, `buildSnapshotManifest()`, `isSafeUrl()`, and optional `slugRedirects` contract.
  - `@shaijo-portfolio/portfolio-ui` (`packages/portfolio-ui`) — router-independent shared presentation components (`ExperienceSection`, `SkillsSection`, `EducationSection`, `CertificationsSection`, `FeaturedProjectPlate`, `ProjectCatalogueCard`, `ProjectMedia`, `ProjectCaseStudyContent`, `EzquelaDiagram`, `ParamparaDiagram`).
- **Backend & hosting (M7–M10):** Independent Vercel deployments for `apps/portfolio` and `apps/cms`, hosted Supabase setup, deploy-hook triggers, and M10 production hardening.

## Monorepo Structure

```text
shaijo-portfolio/
├── apps/
│   ├── portfolio/
│   │   ├── public/
│   │   │   ├── assets/                 # Portrait & project screenshots (WebP)
│   │   │   ├── favicon.svg
│   │   │   └── robots.txt
│   │   ├── src/
│   │   │   ├── components/
│   │   │   │   ├── __tests__/          # Section, layout, project, and CV tests
│   │   │   │   ├── common/             # Safe link controls
│   │   │   │   ├── cv/                 # Generated CV preview & print modal
│   │   │   │   ├── icons/              # Icon mapping
│   │   │   │   ├── layout/             # Navbar, PortfolioShell, Footer
│   │   │   │   ├── projects/           # Featured plates, catalogue cards, diagrams
│   │   │   │   └── sections/           # Prop-driven section components & registry
│   │   │   ├── data/                   # Validated published portfolio snapshot
│   │   │   ├── hooks/                  # Portfolio & project loading hooks
│   │   │   ├── lib/                    # Validation, data source, anchors, SEO metadata
│   │   │   ├── pages/                  # HomePage, ProjectDetailPage, NotFoundPage
│   │   │   └── types/                  # Portfolio schema & layout variant contracts
│   │   ├── index.html
│   │   ├── package.json
│   │   ├── README.md
│   │   ├── vercel.json
│   │   └── vite.config.ts
│   └── cms/                            # Private owner CMS (M6: Auth, routes & read-only dashboard)
│       ├── public/favicon.svg
│       ├── src/
│       │   ├── components/             # Auth route guards & responsive CmsShell/sidebar/header
│       │   ├── context/                # Central AuthProvider + owner allowlist checks
│       │   ├── hooks/                  # useAuth hook
│       │   ├── lib/                    # Env validation, singleton client, statusSummary, cmsQueries
│       │   ├── pages/                  # Login, AuthRecovery, Unauthorized, Dashboard, ModulePlaceholders
│       │   └── types/                  # CMS auth types
│       ├── index.html                  # Includes noindex/nofollow robots meta
│       ├── package.json
│       ├── README.md                   # CMS setup, auth, Mailpit & SQL review docs
│       ├── vercel.json                 # SPA rewrite configuration
│       └── vite.config.ts              # Vite dev/preview server on port 5174
├── docs/
│   └── DATABASE.md                     # Canonical M5 schema, RLS, Storage & RPC reference
├── packages/
│   ├── content-schema/                 # Shared schema contracts & validator (zero runtime deps)
│   └── portfolio-ui/                   # Shared project presentation components (router-agnostic)
├── supabase/                           # Local Supabase config, migrations 0001-0007, seed & pgTAP tests
│   ├── config.jsonc
│   ├── migrations/
│   ├── seed.sql
│   └── tests/
├── .editorconfig
├── .env.example
├── .gitignore
├── package.json
├── pnpm-lock.yaml
└── pnpm-workspace.yaml
```

## Technology Stack

- **Public Frontend:** React 19, TypeScript (strict mode), Vite 8, Tailwind CSS v4, React Router 8
- **Typography & Icons:** Self-hosted Fontsource variable fonts (`Bricolage Grotesque`, `Onest`, `JetBrains Mono`) and `lucide-react`
- **Testing:** Vitest 5, Testing Library (`@testing-library/react`, `@testing-library/jest-dom`), `jsdom`
- **Workspace / Package Manager:** `pnpm@12.28.0` via Corepack

## Getting Started

Prerequisites:

- Node.js `v24.x` (with Corepack)
- Git

Prepare `pnpm` via Corepack and install workspace dependencies:

```powershell
corepack install
corepack pnpm install --frozen-lockfile
```

## Commands

Run commands from the repository root:

```powershell
corepack pnpm dev:portfolio          # Start Vite dev server for apps/portfolio using configured snapshot source
corepack pnpm dev:portfolio:fixture  # Explicit local dev fixture mode (`mockPortfolioData`, dev server only)
corepack pnpm test:portfolio         # Run public portfolio Vitest suite
corepack pnpm typecheck:portfolio    # Run strict TypeScript check (tsc -b)
corepack pnpm build:portfolio        # Typecheck & build production bundle to apps/portfolio/dist
corepack pnpm preview:portfolio      # Preview the built portfolio bundle locally

corepack pnpm dev:cms                # Start Vite dev server for apps/cms on port 5174
corepack pnpm test:cms               # Run CMS Vitest suite
corepack pnpm typecheck:cms          # Run strict TypeScript check (tsc -b)
corepack pnpm build:cms            # Typecheck & build production bundle to apps/cms/dist
corepack pnpm preview:cms          # Preview the built CMS bundle locally

corepack pnpm typecheck:content-schema # Typecheck @shaijo-portfolio/content-schema
corepack pnpm test:content-schema      # Run content-schema validator tests
corepack pnpm build:content-schema     # Build TypeScript output for content-schema

corepack pnpm typecheck:portfolio-ui   # Typecheck @shaijo-portfolio/portfolio-ui
corepack pnpm test:portfolio-ui        # Run shared project UI component tests
corepack pnpm build:portfolio-ui       # Build TypeScript output for portfolio-ui

corepack pnpm db:start               # Start local Supabase stack in Docker (:54321-:54324)
corepack pnpm db:status              # Print local Supabase service URLs & keys
corepack pnpm db:reset               # Reset local DB, apply 0001-0010 migrations & seed.sql
corepack pnpm exec supabase test db  # Run pgTAP schema, RLS, Storage, snapshot & RPC suites
corepack pnpm db:stop                # Stop local Supabase Docker containers
```

## Local Supabase Development

Prerequisites:

- Docker Desktop (running)
- Supabase CLI (installed locally via root `devDependencies`; invoke with `corepack pnpm exec supabase` or the `db:*` root scripts above—no global install required)

Common local workflow:

```powershell
corepack pnpm db:start   # Boots PostgreSQL 17, Auth, Storage, Studio, and API containers
corepack pnpm db:status  # Displays local API URL and anon/service_role keys for local testing
corepack pnpm db:reset               # Reapplies migrations cleanly from scratch and runs synthetic supabase/seed.sql
corepack pnpm exec supabase test db  # Runs pgTAP tests under supabase/tests/
corepack pnpm db:stop                # Stops local containers when finished
```

### Environment Variables & Separation

- Copy `.env.example` to a local ignored `.env` file when working with local or future CMS database scripts. Never commit real credentials or `.env` files.
- `SUPABASE_SERVICE_ROLE_KEY` is **server-side only** and must never appear in browser bundles, `VITE_*` variables, or public snapshots.
- Local development uses Dockerized local Supabase containers (`http://127.0.0.1:54321`) completely separate from any future hosted production project, with public signup and anonymous sign-ins disabled in `supabase/config.jsonc`.
- **`apps/portfolio` remains independent of Supabase at runtime:** no Supabase SDK or `VITE_SUPABASE_*` keys are included in the public portfolio bundle.

## Public Portfolio Architecture

- **Build-Time Static Snapshot Consumption (M7.6):** During `build:portfolio` (and local `dev:portfolio` unless `dev:portfolio:fixture` is explicitly launched), [snapshotLoader.ts](./apps/portfolio/src/lib/snapshotLoader.ts) fetches `manifests/latest.json` (`cache: 'no-store'`), validates the manifest via `@shaijo-portfolio/content-schema`, downloads the exact immutable `snapshots/v1/portfolio-<sha256>.json` object, verifies downloaded UTF-8 bytes against the expected SHA-256 digest and byte size, validates the full payload with `validatePortfolioData()`, bakes it statically into `virtual:published-portfolio`, and emits `dist/snapshot-build-report.json`.
- **Fail-Closed Guarantee & Runtime Independence:** Production builds (`vite build`) strictly reject `PORTFOLIO_USE_DEV_FIXTURE=true` and fail closed on missing configuration, unreachable manifests/snapshots, hash mismatches, unsupported `schemaVersion`, or invalid schemas—never falling back to stale bundles or static mock data. `apps/portfolio` has zero runtime Supabase dependencies and makes zero browser calls to Supabase APIs or Storage manifests.
- **How CMS Publishing Becomes Live:** Publishing/unpublishing/reconciling in `apps/cms` via `publish-portfolio` updates `portfolio-snapshots/manifests/latest.json` and optionally sends an asynchronous Vercel deploy hook (`ENABLE_VERCEL_DEPLOY_HOOK=true`). The next Vercel production build (`pnpm --filter @shaijo-portfolio/portfolio build` with `PORTFOLIO_SNAPSHOT_BASE_URL` or `SUPABASE_URL`) fetches and bakes that newly referenced immutable snapshot into static output.
- **Validated Content Boundary & Redirects:** UI components receive `PublishedPortfolioData` props through `portfolioSource`. Retired project slugs in `slugRedirects` are resolved via [slugRedirects.ts](./apps/portfolio/src/lib/slugRedirects.ts) and `<Navigate replace />` cleanly while rejecting self-loops, cycles, and unpublished draft targets. Because Vercel hosts this Vite app via the `/index.html` SPA rewrite in `apps/portfolio/vercel.json`, in-app slug redirects operate at route render time (HTTP `200`, not edge HTTP `301`/`308`).
- **Configuration-Driven Sections:** `SectionRenderer` renders enabled sections dynamically by `order` and `layoutVariant` from `DEFAULT_SECTION_REGISTRY` (`hero`, `projects`, `experience`, `about`, `skills`, `education`, `certifications`, `contact`), while keeping optional `writing` disabled by default.
- **Generated CV Fallback:** When `cvAsset.url` is provided, Navbar and Hero render a direct document link; when omitted and `cvAsset.generatedFallback === true`, they open an accessible print-to-PDF CV modal generated strictly from published portfolio data with `@media print` A4 styles.
- **SEO & Client-Side Rendering Note:** `seoMetadata.ts` dynamically updates document titles, descriptions, `<link rel="canonical">` (when `canonicalBaseUrl` is configured), Open Graph, and Twitter/X card tags per route and cleans up on navigation. Because `apps/portfolio` uses client-side Vite rendering, crawler/social-preview prerendering (or static generation) and `sitemap.xml` generation remain scoped for production deployment hardening once the live domain is finalized.

## CMS & Backend Architecture (M5–M7 + M8.1–M8.3 Complete, M8.4–M10 Deferred)

- **Runtime Independence:** `apps/portfolio` remains independent of runtime Supabase queries in visitor browsers; it bakes validated published snapshots statically at build time.
- **Database Security & Allowlist (M5):** PostgreSQL RLS restricts base tables to allowlisted owners (`public.portfolio_admins`), revokes direct browser writes, excludes `private` helpers from PostgREST, and keeps publishing/visibility/media-deletion/snapshot-lock RPCs restricted to trusted `service_role` callers. See [docs/DATABASE.md](./docs/DATABASE.md).
- **Private CMS (`apps/cms` — M6–M8.3):** Uses browser-safe `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` only, enforces `portfolio_admins` verification before rendering protected routes, supports project, experience, skill, skill-category, education, and certification draft CRUD/revisions/preview and trusted Edge Function snapshot publishing/reconciliation. See [apps/cms/README.md](./apps/cms/README.md).
- **Deferred Scope (M8.4–M10):** Remaining content editors (Profile/Settings/Navigation) and archival workflows (`M8.4–M8.5`), media upload/promotion/library and theme customization (`M9`), and production domain/CORS/hosting hardening (`M10`) remain planned.
