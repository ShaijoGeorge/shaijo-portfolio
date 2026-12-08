# shaijo-portfolio

Monorepo for Shaijo George's portfolio platform, split into a public portfolio application and a private content management application.

## Status

- **`apps/portfolio`:** Initial React application scaffold is in place with TypeScript, Vite, Tailwind CSS v4, and minimal client-side routing (`/` and `*` fallback). Portfolio design, content sections, and backend integrations are not implemented yet.
- **`apps/cms`:** Planned; not yet implemented.
- **`packages/`:** Planned for shared types, schemas, and helpers as needed.
- **Backend & hosting:** Supabase and Vercel integrations are planned and not yet configured.

## Architecture

- **`apps/portfolio`:** Public portfolio application scaffold (React 19, TypeScript, Vite, Tailwind CSS v4, React Router).
- **`apps/cms` (planned):** Private owner dashboard for managing drafts, media, layout settings, and publishing.
- **`packages/` (planned):** Shared TypeScript types, validation schemas, UI renderer, and data-access helpers, introduced as needed.

## Technology stack

- **Frontend (`apps/portfolio`):** React 19, TypeScript, Vite, Tailwind CSS v4, React Router
- **Workspace / package manager:** pnpm `12.28.0` via Corepack
- **Backend & hosting (planned):** Supabase (PostgreSQL, Auth, Storage) and separate Vercel deployments for each application

## Monorepo structure

```text
shaijo-portfolio/
├── apps/
│   ├── portfolio/              # Public portfolio app scaffold
│   │   ├── index.html
│   │   ├── package.json
│   │   ├── README.md
│   │   ├── tsconfig.app.json
│   │   ├── tsconfig.json
│   │   ├── tsconfig.node.json
│   │   ├── vite.config.ts
│   │   └── src/
│   │       ├── App.tsx
│   │       ├── index.css
│   │       ├── main.tsx
│   │       └── pages/
│   │           ├── HomePage.tsx
│   │           └── NotFoundPage.tsx
│   └── cms/                    # Private CMS app (planned)
├── packages/                   # Shared packages (planned)
├── .editorconfig
├── .gitignore
├── package.json
├── pnpm-lock.yaml
├── pnpm-workspace.yaml
└── README.md
```

## Development setup

Prerequisites:

- Node.js `v24.21.0`
- Corepack `0.36.0` (manages `pnpm@12.28.0` from `package.json`)
- Git

Prepare the pinned package manager and install workspace dependencies:

```powershell
corepack install
corepack pnpm -v
corepack pnpm install
```

## Root commands

Run commands from the repository root:

```powershell
corepack pnpm dev:portfolio
corepack pnpm typecheck:portfolio
corepack pnpm build:portfolio
corepack pnpm preview:portfolio
```
