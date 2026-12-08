# shaijo-portfolio

Monorepo for Shaijo George's portfolio platform, split into a public portfolio application and a private content management application.

## Status

Repository structure and package manager configuration are initialized. Application scaffolding, shared packages, backend setup, and deployments have not been started yet.

## Planned architecture

- **`apps/portfolio` (planned):** Public portfolio website displaying published profile, experience, projects, skills, education, and contact links.
- **`apps/cms` (planned):** Private owner dashboard for managing drafts, media, layout settings, and publishing.
- **`packages/` (planned):** Shared TypeScript types, validation schemas, UI renderer, and data-access helpers, introduced as needed.

## Technology stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4 (planned)
- **Workspace / package manager:** pnpm `12.28.0` via Corepack
- **Backend & hosting (planned):** Supabase (PostgreSQL, Auth, Storage) and separate Vercel deployments for each application

## Monorepo structure

```text
shaijo-portfolio/
├── apps/
│   ├── portfolio/        # Public portfolio app (planned)
│   └── cms/              # Private CMS app (planned)
├── packages/             # Shared packages (planned)
├── .editorconfig
├── .gitignore
├── package.json
├── pnpm-workspace.yaml
└── README.md
```

## Development setup

Prerequisites:

- Node.js `v24.21.0`
- Corepack `0.36.0` (manages `pnpm@12.28.0` from `package.json`)
- Git

Prepare the pinned package manager locally using Corepack:

```powershell
corepack install
corepack pnpm -v
```

Workspace commands for building, type-checking, linting, and running dev servers will be added as the applications are scaffolded.
