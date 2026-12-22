# Prowider

Prowider is a lead generation and automatic distribution system. Customers submit service enquiries at `/request-service`; each lead is assigned to exactly three eligible providers using mandatory-provider rules, persistent round-robin rotation, and monthly quotas. Providers see live lead updates on `/dashboard`, and subscriptions are activated only by signed payment webhooks.

Quota note: the dashboard shows **Quota used**, which is the number of quota slots consumed since the last reset. A successful payment webhook resets a provider's current-month quota to 10, so a provider can receive more than 10 leads in one calendar month if their subscription is renewed. Allocation still enforces the current `used < quotaLimit` rule at the moment each lead is assigned.

## Stack

- Next.js App Router with TypeScript strict mode
- PostgreSQL with Prisma migrations
- Tailwind CSS
- Vitest integration tests against PostgreSQL
- Server-Sent Events plus polling fallback for live dashboard updates

## Pages

- `/` — landing page
- `/request-service` — customer enquiry form
- `/dashboard` — provider dashboard with search, service filter, pagination, and live updates
- `/test-tools` — protected admin/test panel
- `/test-tools/login` — admin sign-in

## Setup

1. Install dependencies: `npm install`
2. Copy `.env.example` to `.env` and fill in values.
3. Generate Prisma Client: `npm run db:generate`
4. Apply migrations: `npm run db:migrate:deploy` for an existing database, or `npm run db:migrate` for local migration development.
5. Seed demo data: `npm run db:seed`
6. Run the app: `npm run dev`

For tests, set `TEST_DATABASE_URL` to a separate PostgreSQL test database. The Vitest global setup runs `prisma migrate deploy` against that database before tests.

## Environment variables

See `.env.example` for placeholders.

- `DATABASE_URL` — application PostgreSQL connection string.
- `TEST_DATABASE_URL` — PostgreSQL connection string used by Vitest.
- `NEXT_PUBLIC_APP_URL` — public app URL used for links/callbacks.
- `WEBHOOK_SECRET` — shared secret for payment webhook HMAC signatures.
- `TEST_TOOLS_PASSWORD` — password required to sign in to `/test-tools`.
- `TEST_TOOLS_SESSION_SECRET` — secret used to sign the admin session cookie.
- `NOTIFICATION_MODE` — `console` or `resend`.
- `RESEND_API_KEY` — Resend API key, required only when `NOTIFICATION_MODE=resend`.
- `RESEND_FROM_EMAIL` — optional sender for Resend, defaults to `Prowider <onboarding@resend.dev>`.
- `NOTIFICATION_OVERRIDE_TO` — optional address that receives all notification emails in Resend mode.
- `FORCE_NOTIFICATION_FAILURE` — optional env flag (`true`) to force notification failures.
- `CONCURRENCY_BASE_URL` — base URL used by `npm run concurrency:test`, defaults to `http://localhost:3000`.

## Notification modes

Notifications are sent through a small driver interface in `src/lib/notifications/service.ts`.

- `console` mode logs the email and marks the notification `SENT`. This is the default when `RESEND_API_KEY` is not set.
- `resend` mode sends through the Resend HTTP API when `NOTIFICATION_MODE=resend` and `RESEND_API_KEY` is set.
- `NOTIFICATION_OVERRIDE_TO` redirects every outgoing notification to one address for demos.
- `/test-tools` can toggle forced notification failure. The setting is stored in PostgreSQL (`AppSetting`) so it survives restarts and works across serverless instances. Failed notifications keep `attempts` and `lastError`, and `/api/test-tools/retry-notifications` retries them without creating new assignments.

## Scripts

- `npm run dev` — development server
- `npm run build` — production build
- `npm run start` — production server
- `npm run lint` — ESLint
- `npm run typecheck` — TypeScript check
- `npm run format` — Prettier write
- `npm run format:check` — Prettier check
- `npm run test` — Vitest
- `npm run db:generate` — generate Prisma Client
- `npm run db:migrate` — create/apply migrations in development
- `npm run db:migrate:deploy` — apply migrations in production/test databases
- `npm run db:seed` — seed services, providers, mappings, and current-month quotas
- `npm run concurrency:test` — fire 20 parallel lead submissions at the running app and print a pass/fail report

## Admin access

`/test-tools` requires `TEST_TOOLS_PASSWORD`. The password is provided separately by the project owner and must be set as an environment variable; it is not committed to the repository. The admin session cookie is signed with `TEST_TOOLS_SESSION_SECRET`.

## Live demo

Live demo: https://prowider-self.vercel.app

It uses the hosted Supabase PostgreSQL database; see `docs/DEPLOYMENT.md` for deployment details and environment variables.
