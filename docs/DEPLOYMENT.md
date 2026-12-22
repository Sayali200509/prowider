# Deployment

## Current status

Migrations and seed have been applied to the Supabase PostgreSQL database, and the full Vitest suite plus the concurrency script pass against it. The live Vercel deployment is pending: connect the GitHub repo in Vercel, set the environment variables below, and deploy.

## Vercel environment variables

Set these in the Vercel project settings. `.env.example` mirrors the same names.

| Variable                     | Required           | Description                                                                                                                                 |
| ---------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`               | Yes                | Pooled Postgres connection string used by the app at runtime. For Supabase use the transaction pooler on port `6543` with `pgbouncer=true`. |
| `DIRECT_URL`                 | Yes for migrations | Direct Postgres connection string on port `5432`. Prisma uses it for `migrate deploy`; the runtime app uses `DATABASE_URL`.                 |
| `TEST_DATABASE_URL`          | Tests only         | Separate Postgres schema/database for Vitest. Not needed by the deployed app.                                                               |
| `NEXT_PUBLIC_APP_URL`        | Yes                | Public production URL, e.g. `https://prowider.vercel.app`.                                                                                  |
| `WEBHOOK_SECRET`             | Yes                | Shared secret for payment webhook HMAC-SHA256 signatures. Never expose to the browser.                                                      |
| `TEST_TOOLS_PASSWORD`        | Yes                | Password required to sign in to `/test-tools`. Handed over separately; do not commit it.                                                    |
| `TEST_TOOLS_SESSION_SECRET`  | Yes                | Secret used to HMAC-sign the admin session cookie.                                                                                          |
| `NOTIFICATION_MODE`          | No                 | `console` or `resend`. Defaults to console behavior when Resend is not configured.                                                          |
| `RESEND_API_KEY`             | No                 | Resend API key, required only when `NOTIFICATION_MODE=resend`.                                                                              |
| `RESEND_FROM_EMAIL`          | No                 | Sender for Resend, defaults to `Prowider <onboarding@resend.dev>`.                                                                          |
| `NOTIFICATION_OVERRIDE_TO`   | No                 | Redirects all notification emails to one address for demos.                                                                                 |
| `FORCE_NOTIFICATION_FAILURE` | No                 | `true` forces notification failures; the `/test-tools` toggle is the persistent equivalent.                                                 |
| `CONCURRENCY_BASE_URL`       | Tests only         | Base URL for `npm run concurrency:test`; defaults to `http://localhost:3000`.                                                               |

`vercel.json` sets the function region to `dub1` (Dublin) to match the `eu-west-1` database. `package.json` includes `postinstall: prisma generate`, so Vercel generates the Prisma Client during install.

## Database setup already performed

Against the Supabase database:

```bash
npm run db:migrate:deploy
npm run db:seed
```

The seed creates three services, eight providers (`provider1@example.com` … `provider8@example.com`), provider-service mappings, and current-month quota rows. It is safe to run twice.

For a fresh environment, run the same commands after setting `DATABASE_URL` and `DIRECT_URL`.

## App deployment

1. Import `Sayali200509/prowider` into Vercel.
2. Set the environment variables above.
3. Deploy. Vercel runs `npm install` (which runs `prisma generate`) and `npm run build`.
4. Verify `GET /api/health` returns `{ "ok": true, "database": "up" }`.

For Render/Railway, use the same variables and run `npm run build` then `npm run start`.

## Verification checklist after deploy

1. Open the live URL `/api/health` and confirm the database is up.
2. Submit a lead at `/request-service` and confirm `/dashboard` updates without refresh.
3. Confirm data persists by redeploying and checking the lead is still present.
4. Sign in to `/test-tools` with `TEST_TOOLS_PASSWORD` and run a bulk lead test.
5. Simulate a payment webhook from `/test-tools` and confirm quota reset happens once.
6. Run `CONCURRENCY_BASE_URL=<live-url> npm run concurrency:test` and confirm zero violations.

## Secrets

Never commit `.env`. Production secrets must be set in Vercel environment variables, not in the repository.
