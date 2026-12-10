# `@shaijo-portfolio/portfolio`

Public static portfolio application built with React 19, TypeScript, Vite 8, Tailwind CSS v4, and React Router.

## Build-Time Snapshot Consumption & Fail-Closed Architecture

`apps/portfolio` has **zero runtime Supabase SDK dependencies** and executes **no browser requests** to Supabase Storage or PostgreSQL.

During build (`vite build`) or snapshot-backed dev (`vite dev`):

1. `vite.config.ts` resolves the snapshot base URL from `PORTFOLIO_SNAPSHOT_BASE_URL` (or derives `${SUPABASE_URL}/storage/v1/object/public/portfolio-snapshots`).
2. `src/lib/snapshotLoader.ts` fetches `manifests/latest.json` (`cache: 'no-store'`) and validates it via `validateSnapshotManifest()` (`@shaijo-portfolio/content-schema`).
3. It downloads the exact immutable `snapshots/v1/portfolio-<sha256>.json` object inside that validated base URL (never following arbitrary external URLs).
4. `verifyAndParsePublishedSnapshotBytes()` verifies exact byte size against `manifest.byteSize` (`<= 2 MiB`), computes SHA-256 over the downloaded UTF-8 bytes against `manifest.sha256`, validates `PublishedPortfolioData` via `validatePortfolioData()`, and checks schemaVersion/project count parity.
5. `vite.config.ts` injects the verified JSON statically through `virtual:published-portfolio` and emits a secret-free build report to `dist/snapshot-build-report.json`.

### Fail-Closed Behavior

Production builds (`corepack pnpm build:portfolio`) **fail closed** and never fall back to static mock data when:
- `PORTFOLIO_SNAPSHOT_BASE_URL` and `SUPABASE_URL` are both missing, or use non-`https:` URLs (only `localhost` / `127.0.0.1` allow `http:`).
- `PORTFOLIO_USE_DEV_FIXTURE=true` is set during `vite build` (strictly forbidden in production builds).
- `manifests/latest.json` or its referenced immutable snapshot returns non-2xx / invalid JSON.
- Byte size or computed SHA-256 differs from the manifest.
- Canonical `@shaijo-portfolio/content-schema` validation fails.

### Local Development Modes vs. Local Supabase Builds

- **Local snapshot dev (`corepack pnpm dev:portfolio`):** Connects to your configured `PORTFOLIO_SNAPSHOT_BASE_URL` / `SUPABASE_URL` (for example `http://127.0.0.1:54321/storage/v1/object/public/portfolio-snapshots`). Fails clearly if `manifests/latest.json` is absent.
- **Explicit dev fixture (`corepack pnpm dev:portfolio:fixture`):** Explicitly runs Vite in `--mode fixture` (`dev` server only) using local static `mockPortfolioData`. This never enables mock data in `vite build`.
- **Production snapshot build on Vercel:** Set `PORTFOLIO_SNAPSHOT_BASE_URL=https://<project-ref>.supabase.co/storage/v1/object/public/portfolio-snapshots` (or `SUPABASE_URL`) in Vercel Project Environment Variables (no `VITE_SUPABASE_*`, no `SUPABASE_SERVICE_ROLE_KEY`, no `VERCEL_DEPLOY_HOOK_URL`). When CMS publishing updates `manifests/latest.json` (and optionally triggers `VERCEL_DEPLOY_HOOK_URL`), the **next Vercel deployment** bakes the newly published snapshot into static assets.

## Slug Redirects & Routing Behavior

- `src/lib/slugRedirects.ts` resolves retired `slugRedirects` entries from the validated snapshot at route render time inside `usePublishedProject.ts` + `ProjectDetailPage.tsx` (`<Navigate to="/projects/<newSlug>" replace />`), updating canonical SEO metadata cleanly.
- Self-redirects, multi-hop cycles, ambiguous duplicate `oldSlug` rules, and targets absent from published `projects` resolve strictly to `NotFoundPage` without exposing unpublished drafts.
- **Routing limit note:** Because Vercel serves the Vite SPA via the `/index.html` catch-all rewrite in `vercel.json`, client-side route redirects return HTTP `200` and execute in React Router rather than emitting edge HTTP `301`/`308` responses. `generateVercelRedirectRules()` provides validated permanent rule definitions if a pre-generated Vercel Build Output step is added later.

## Troubleshooting Missing or Invalid Snapshots

- **`Published snapshot source is not configured`:** Provide `PORTFOLIO_SNAPSHOT_BASE_URL` (or `SUPABASE_URL`) in your build environment (see `.env.example` / root `.env.example`).
- **`HTTP 404` on `manifests/latest.json`:** Run **Rebuild Published Snapshot** in `apps/cms` (`/projects` or project editor) or publish a valid project revision via `publish-portfolio` so `portfolio-snapshots/manifests/latest.json` is generated.
- **`Snapshot SHA-256 mismatch`:** Do not edit objects inside `snapshots/v1/` directly; run **Rebuild Published Snapshot** in the CMS to regenerate a verified manifest.

## Scripts

Run from the repository root:

```powershell
corepack pnpm dev:portfolio
corepack pnpm dev:portfolio:fixture
corepack pnpm test:portfolio
corepack pnpm typecheck:portfolio
corepack pnpm build:portfolio
corepack pnpm preview:portfolio
```
