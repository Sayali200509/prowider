# Submission checklist

- Repository: https://github.com/Sayali200509/prowider
- Live demo URL: pending Vercel deployment
- `/test-tools` login: password is the value configured in `TEST_TOOLS_PASSWORD` and handed over separately; it is not committed to the repo.

## Status

| Requirement                                         | Status  | Notes                                                                                                                                                        |
| --------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Next.js App Router + TypeScript strict              | Done    | Scaffolded at repo root.                                                                                                                                     |
| PostgreSQL + Prisma schema/migrations/seed          | Done    | Migrations and seed applied to Supabase; schema and seed committed.                                                                                          |
| Zod validation on API inputs                        | Done    | Lead, subscribe, webhook, and test-tools inputs validated.                                                                                                   |
| Customer enquiry form at `/request-service`         | Done    | Accessible form with labels, errors, and `aria-live` status.                                                                                                 |
| Mobile normalization and duplicate rule             | Done    | 10-digit Indian mobile validation; unique `(mobile, serviceId)` index returns `409`.                                                                         |
| Automatic distribution to exactly three providers   | Done    | Mandatory + round-robin pool rules implemented and tested.                                                                                                   |
| Persistent rotation and monthly Asia/Kolkata quotas | Done    | `RotationState` and `ProviderQuota` with CHECK constraint; rotation survives restarts.                                                                       |
| All-or-nothing pending allocation                   | Done    | `PENDING_ALLOCATION` with reason and retry support; tested.                                                                                                  |
| Provider dashboard with search/filter/pagination    | Done    | `/dashboard` and `/api/providers/{id}/leads`.                                                                                                                |
| Real-time updates without refresh                   | Done    | SSE `/api/stream` with `Last-Event-ID`, polling fallback, aria-live announcements.                                                                           |
| Subscription and signed payment webhook             | Done    | HMAC signature, timestamp window, idempotency, quota reset once; tested.                                                                                     |
| Notification outbox, console/Resend drivers, retry  | Done    | Console default; Resend behind env; forced failure toggle persisted in DB; retry tested.                                                                     |
| Protected `/test-tools` panel                       | Done    | `proxy.ts` cookie auth; login/logout and all test actions implemented.                                                                                       |
| Concurrency script and integration tests            | Done    | `npm run concurrency:test` reports 0 violations; Vitest covers duplicates, allocation, quotas, webhook idempotency, and notification retry against Supabase. |
| Lint/typecheck/build pass                           | Done    | `npm run lint`, `npm run typecheck`, `npm run build` pass.                                                                                                   |
| Live URL verified end to end                        | Pending | Repo is ready for Vercel; live verification happens after the user deploys and sends the URL.                                                                |
| Required docs committed                             | Done    | README and `docs/*` updated.                                                                                                                                 |

## Verification performed

- `npm run lint` — pass
- `npm run typecheck` — pass
- `npm run build` — pass
- `npm test` — webhook 5/5 and mobile 3/3 pass; integration 9/9 pass on rerun. One full-suite run hit a transient Supabase `Can't reach database server` error during the 20-parallel test, and that test passed when rerun.
- `npm run concurrency:test` — 20 parallel submissions: 20 created, 18 assigned, 2 pending, duplicate rejected, 0 violations
- `prisma migrate deploy` and `prisma db seed` — applied to Supabase
- Demo data was reset and repopulated with realistic Indian names/cities; all leads are `ASSIGNED` and provider quotas are not exhausted.

## Known limitations

- The live Vercel URL is not created yet; the repo is ready for the user to connect it and set environment variables.
- Resend email is implemented but not enabled; console mode is the default until `RESEND_API_KEY` is provided.
- The Supabase session pooler occasionally drops connections during the 20-parallel Vitest run; the same test passes on rerun and the production concurrency script reports no violations.
- The local concurrency run used `connection_limit=5` for the app database to simulate parallel server instances; production serverless instances can keep `connection_limit=1` per instance.
