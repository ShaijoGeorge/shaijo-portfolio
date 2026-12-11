# `packages/`

Shared workspace packages for `shaijo-portfolio`.

## `@shaijo-portfolio/content-schema` (`packages/content-schema`)

- **Owns:** Canonical `PublishedPortfolioData`, `ProjectItem`, `ExperienceItem`, `SkillItem`, `SkillCategoryItem`, `EducationItem`, `CertificationItem`, `SlugRedirectItem`, section/theme/layout TypeScript contracts, `validatePortfolioData()`, `validateProjectItem()`, `validateExperienceItem()`, `validateSkillItem()`, `validateSkillCategoryItem()`, `validateEducationItem()`, `validateCertificationItem()`, `PortfolioValidationError`, `assemblePublishedPortfolio()`, snapshot helpers (`serializePublishedSnapshot()`, `buildSnapshotManifest()`, `validateSnapshotManifest()`, `resolveSnapshotManifestUrl()`, `resolveImmutableSnapshotUrl()`, `verifyAndParsePublishedSnapshotBytes()`, `computeSha256Hex()`, `buildImmutableSnapshotPath()`, `SNAPSHOT_BUCKET_ID`, `SNAPSHOT_MAX_BYTES`, `LATEST_MANIFEST_OBJECT_PATH`), `isSafeUrl()`, `isValidSlug()`, `isValidHexColor()`, and `getOrderedEnabledSections()`.
- **Snapshot Strategy (M7.2 / M7.5 / M7.6):** `assemblePublishedPortfolio()` deterministically transforms published database RPC rows into validated `PublishedPortfolioData` JSON; `serializePublishedSnapshot()` and `buildSnapshotManifest()` produce immutable SHA-256 Storage objects (`snapshots/v1/portfolio-<sha256>.json`, `Cache-Control: public, max-age=31536000, immutable`) and lightweight mutable manifests (`manifests/latest.json`, `Cache-Control: 0`); `verifyAndParsePublishedSnapshotBytes()` verifies downloaded bytes, SHA-256 checksums, and canonical schema during `apps/portfolio` builds.
- **Consumers:** `apps/portfolio`, future `apps/cms` editors & trusted snapshot workflows, and future Deno Edge Functions.
- **Runtime restrictions:** Zero third-party runtime dependencies, zero React/DOM/Node/Supabase imports; uses explicit `.ts` relative module imports for direct TypeScript and Deno compatibility.
- **Checks:**
  ```powershell
  corepack pnpm typecheck:content-schema
  corepack pnpm test:content-schema
  corepack pnpm build:content-schema
  ```

## `@shaijo-portfolio/portfolio-ui` (`packages/portfolio-ui`)

- **Owns:** Shared pure React presentation components (`ExperienceSection`, `SkillsSection`, `EducationSection`, `CertificationsSection`, `FeaturedProjectPlate`, `ProjectCatalogueCard`, `ProjectMedia`, `ProjectCaseStudyContent`, `SafeActionLink`, `EzquelaDiagram`, `ParamparaDiagram`).
- **Consumers:** `apps/portfolio` (via React Router `<Link>` adapter and section wrappers) and private `apps/cms` draft previews (`ProjectPreviewPage`, `ExperiencePreviewPage`, `SkillPreviewPage`, `SkillCategoryPreviewPage`, `EducationPreviewPage`, `CertificationPreviewPage`).
- **Runtime restrictions:** Depends only on React 19 (peer), `lucide-react`, and `@shaijo-portfolio/content-schema`. Contains no `react-router` runtime dependency, no `@supabase/supabase-js` dependency, and no application-specific layout or CSS imports (relies on Daylight Architectural Dossier CSS variables provided by host apps).
- **Checks:**
  ```powershell
  corepack pnpm typecheck:portfolio-ui
  corepack pnpm test:portfolio-ui
  corepack pnpm build:portfolio-ui
  ```
