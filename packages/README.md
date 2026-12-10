# `packages/`

Shared workspace packages for `shaijo-portfolio`.

## `@shaijo-portfolio/content-schema` (`packages/content-schema`)

- **Owns:** Canonical `PublishedPortfolioData`, `ProjectItem`, `SlugRedirectItem`, section/theme/layout TypeScript contracts, `validatePortfolioData()`, `validateProjectItem()`, `PortfolioValidationError`, `assemblePublishedPortfolio()`, `isSafeUrl()`, `isValidSlug()`, `isValidHexColor()`, and `getOrderedEnabledSections()`.
- **Snapshot Strategy (M7.2+):** `assemblePublishedPortfolio()` deterministically transforms published database RPC rows into validated `PublishedPortfolioData` JSON suitable for immutable versioned Storage objects (`snapshots/v1/portfolio-<sha256>.json`, `Cache-Control: public, max-age=31536000, immutable`) referenced by a lightweight mutable manifest (`manifests/latest.json` with short cache / revalidation).
- **Consumers:** `apps/portfolio`, future `apps/cms` editors & trusted snapshot workflows, and future Deno Edge Functions.
- **Runtime restrictions:** Zero third-party runtime dependencies, zero React/DOM/Node/Supabase imports; uses explicit `.ts` relative module imports for direct TypeScript and Deno compatibility.
- **Checks:**
  ```powershell
  corepack pnpm typecheck:content-schema
  corepack pnpm test:content-schema
  corepack pnpm build:content-schema
  ```

## `@shaijo-portfolio/portfolio-ui` (`packages/portfolio-ui`)

- **Owns:** Shared pure React project presentation components (`FeaturedProjectPlate`, `ProjectCatalogueCard`, `ProjectMedia`, `ProjectCaseStudyContent`, `SafeActionLink`, `EzquelaDiagram`, `ParamparaDiagram`).
- **Consumers:** `apps/portfolio` (via React Router `<Link>` adapter) and future private `apps/cms` project draft preview (via preview callbacks).
- **Runtime restrictions:** Depends only on React 19 (peer), `lucide-react`, and `@shaijo-portfolio/content-schema`. Contains no `react-router` runtime dependency, no `@supabase/supabase-js` dependency, and no application-specific layout or CSS imports (relies on Daylight Architectural Dossier CSS variables provided by host apps).
- **Checks:**
  ```powershell
  corepack pnpm typecheck:portfolio-ui
  corepack pnpm test:portfolio-ui
  corepack pnpm build:portfolio-ui
  ```
