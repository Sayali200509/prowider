# Prowider

Lead generation and automatic distribution system.

## Stack

- Next.js App Router, TypeScript strict mode
- PostgreSQL with Prisma
- Tailwind CSS
- Vitest

## Setup

1. Install dependencies: `npm install`
2. Copy `.env.example` to `.env` and fill in values.
3. Generate Prisma Client: `npm run db:generate`
4. Create a migration: `npm run db:migrate`
5. Seed demo data: `npm run db:seed`
6. Run the app: `npm run dev`

## Scripts

- `npm run dev` — development server
- `npm run build` — production build
- `npm run lint` — ESLint
- `npm run typecheck` — TypeScript check
- `npm run test` — Vitest
- `npm run db:migrate` — create/apply migrations
- `npm run db:seed` — seed services, providers, mappings, quotas
- `npm run concurrency:test` — fire parallel lead submissions at the running app
