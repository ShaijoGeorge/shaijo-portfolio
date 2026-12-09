# `@shaijo-portfolio/portfolio`

Public portfolio application built with React 19, TypeScript, Vite 8, Tailwind CSS v4, and React Router.

## Key Features

- Validated `PublishedPortfolioData` contract and URL/slug sanitization (`src/lib/validatePortfolio.ts`).
- Configuration-driven section rendering (`SectionRenderer`) supporting ordered, toggleable sections and allowlisted layout variants.
- Project catalogue with category filters, custom architecture diagrams, and `/projects/:slug` case-study pages.
- Direct CV link support with an accessible print-to-PDF CV fallback (`src/components/cv/ResumeModal.tsx`).
- Client-side route metadata (`title`, `description`, `canonical`, Open Graph, and Twitter/X tags) and `public/robots.txt`.

## Scripts

Run from the repository root:

```powershell
corepack pnpm dev:portfolio
corepack pnpm test:portfolio
corepack pnpm typecheck:portfolio
corepack pnpm build:portfolio
corepack pnpm preview:portfolio
```
