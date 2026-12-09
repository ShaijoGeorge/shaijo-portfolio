# shaijo-portfolio

Monorepo for Shaijo George's portfolio platform, structured around a standalone public portfolio application and a planned private content management application.

## Overview & Status

- **`apps/portfolio` (Implemented):** Complete public portfolio application featuring Hero, Selected Projects with category filters & `/projects/:slug` case studies, Experience, About, Skills, Education, Certifications, Contact, generated A4 print/PDF CV fallback, dynamic SEO metadata, and `vercel.json` SPA routing.
- **`supabase/` (Local Foundation Setup):** Local Supabase CLI configuration (`supabase/config.jsonc`) pinned as a root devDependency for local PostgreSQL 17, Auth, and Storage emulation. Migrations, RLS policies, and storage buckets follow in upcoming M5 increments.
- **`apps/cms` (Planned):** Private owner dashboard for managing drafts, revisions, media assets, section layouts, and theme presets.
- **`packages/` (Planned):** Shared TypeScript contracts, validation utilities, and UI modules to be extracted when `apps/cms` consumes them.
- **Backend & hosting (Planned):** Supabase (PostgreSQL, Auth, Storage) for CMS storage/publishing workflows and independent Vercel projects for `apps/portfolio` and `apps/cms`.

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
│   └── cms/                            # Private CMS app (planned)
├── packages/                           # Shared workspace packages (planned)
├── supabase/                           # Local Supabase CLI configuration
│   └── config.jsonc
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
corepack pnpm dev:portfolio       # Start Vite dev server for apps/portfolio
corepack pnpm test:portfolio      # Run Vitest unit & component suite (68 tests)
corepack pnpm typecheck:portfolio # Run strict TypeScript check (tsc -b)
corepack pnpm build:portfolio     # Typecheck & build production bundle to apps/portfolio/dist
corepack pnpm preview:portfolio   # Preview the production bundle locally

corepack pnpm db:start            # Start local Supabase stack in Docker
corepack pnpm db:status           # Print local Supabase service URLs & keys
corepack pnpm db:reset            # Reset local database and apply migrations/seeds
corepack pnpm exec supabase test db # Run pgTAP database schema, RLS, and RPC security tests
corepack pnpm db:stop             # Stop local Supabase Docker containers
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

- **Validated Content Boundary:** UI components receive `PublishedPortfolioData` props from `portfolioSource` after passing `validatePortfolioData` (allowlisted keys, safe URL/slug checks, valid section layout variants, and theme tokens) rather than importing data fixtures directly.
- **Configuration-Driven Sections:** `SectionRenderer` renders enabled sections dynamically by `order` and `layoutVariant` from `DEFAULT_SECTION_REGISTRY` (`hero`, `projects`, `experience`, `about`, `skills`, `education`, `certifications`, `contact`), while keeping optional `writing` disabled by default.
- **Generated CV Fallback:** When `cvAsset.url` is provided, Navbar and Hero render a direct document link; when omitted and `cvAsset.generatedFallback === true`, they open an accessible print-to-PDF CV modal generated strictly from published portfolio data with `@media print` A4 styles.
- **SEO & Client-Side Rendering Note:** `seoMetadata.ts` dynamically updates document titles, descriptions, `<link rel="canonical">` (when `canonicalBaseUrl` is configured), Open Graph, and Twitter/X card tags per route and cleans up on navigation. Because `apps/portfolio` uses client-side Vite rendering, crawler/social-preview prerendering (or static generation) and `sitemap.xml` generation remain scoped for production deployment hardening once the live domain is finalized.

## Planned CMS & Backend Architecture

- **Runtime Independence:** `apps/portfolio` remains independent of runtime Supabase queries in visitor browsers; it reads validated published portfolio content.
- **Publish Pipeline (Planned):** `apps/cms` will authenticate a single owner account via Supabase Auth + PostgreSQL Row Level Security (RLS), manage draft revisions and staged/promoted media assets, and publish validated snapshots that trigger a Vercel Deploy Hook to rebuild `apps/portfolio`.
