# Submission checklist

- Repository: https://github.com/Sayali200509/prowider
- Live demo URL: pending deployment
- `/test-tools` login: password is the value configured in `TEST_TOOLS_PASSWORD` and handed over separately; it is not committed to the repo.

## Status

| Requirement                                         | Status                  | Notes                                                                                                |
| --------------------------------------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------- |
| Next.js App Router + TypeScript strict              | Done                    | Scaffolded at repo root.                                                                             |
| PostgreSQL + Prisma schema/migrations/seed          | Done                    | Migrations and idempotent seed committed; hosted DB pending.                                         |
| Zod validation on API inputs                        | Done                    | Lead, subscribe, webhook, and test-tools inputs validated.                                           |
| Customer enquiry form at `/request-service`         | Done                    | Accessible form with labels, errors, and `aria-live` status.                                         |
| Mobile normalization and duplicate rule             | Done                    | 10-digit Indian mobile validation; unique `(mobile, serviceId)` index returns `409`.                 |
| Automatic distribution to exactly three providers   | Done                    | Mandatory + round-robin pool rules implemented.                                                      |
| Persistent rotation and monthly Asia/Kolkata quotas | Done                    | `RotationState` and `ProviderQuota` with CHECK constraint.                                           |
| All-or-nothing pending allocation                   | Done                    | `PENDING_ALLOCATION` with reason and retry support.                                                  |
| Provider dashboard with search/filter/pagination    | Done                    | `/dashboard` and `/api/providers/{id}/leads`.                                                        |
| Real-time updates without refresh                   | Done                    | SSE `/api/stream` with `Last-Event-ID`, polling fallback, aria-live announcements.                   |
| Subscription and signed payment webhook             | Done                    | HMAC signature, timestamp window, idempotency, quota reset once.                                     |
| Notification outbox, console/Resend drivers, retry  | Done                    | Console default; Resend behind env; forced failure toggle persisted in DB.                           |
| Protected `/test-tools` panel                       | Done                    | `proxy.ts` cookie auth; login/logout and all test actions implemented.                               |
| Concurrency script and integration tests            | Done code / Pending run | Tests and `scripts/concurrency-test.ts` written; DB tests skipped until `TEST_DATABASE_URL` is set.  |
| Lint/typecheck/build pass                           | Done                    | `npm run lint`, `npm run typecheck`, `npm run build` pass locally.                                   |
| `npm test` passes                                   | Partial                 | Mobile unit tests pass; 14 DB integration tests are written but skipped without `TEST_DATABASE_URL`. |
| Live URL verified end to end                        | Pending                 | Requires hosted PostgreSQL and deployment credentials.                                               |
| Required docs committed                             | Done                    | README and `docs/*` updated.                                                                         |

## Known limitations

- Hosted PostgreSQL and deployment credentials are still needed, so the live URL and full DB-backed test run are pending.
- Docker Desktop was not running locally, so a local PostgreSQL container could not be used for the integration test run.
- Resend email is implemented but not enabled; console mode is the default until `RESEND_API_KEY` is provided.
