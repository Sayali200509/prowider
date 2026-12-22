# Deployment

## Current status

The application code is ready for deployment, but the live deployment is pending hosted PostgreSQL credentials and a deployment target/token. No live URL has been created yet; do not treat any URL as official until it is verified end to end.

## Required services

- PostgreSQL: Supabase or Neon free tier.
- App hosting: Vercel, Render, or Railway.
- Email: optional Resend API key. Console notification mode works without it.

## Database setup

1. Create a Supabase/Neon PostgreSQL database.
2. Copy the connection string into `DATABASE_URL`.
3. Create a second database or schema for tests and set `TEST_DATABASE_URL`.
4. Apply migrations:

```bash
npm run db:migrate:deploy
```

5. Seed demo data:

```bash
npm run db:seed
```

The seed creates three services, eight providers (`provider1@example.com` … `provider8@example.com`), the provider-service mappings, and current-month quota rows. It is safe to run twice.

## App deployment

For Vercel:

1. Import `Sayali200509/prowider`.
2. Set environment variables in the Vercel project:
   - `DATABASE_URL`
   - `WEBHOOK_SECRET`
   - `TEST_TOOLS_PASSWORD`
   - `TEST_TOOLS_SESSION_SECRET`
   - `NEXT_PUBLIC_APP_URL` set to the production URL
   - `NOTIFICATION_MODE=console` unless Resend is enabled
   - `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, and `NOTIFICATION_OVERRIDE_TO` only if using Resend
3. Deploy. Vercel runs `npm run build`.
4. After the first deploy, run migrations and seed against the hosted database from a machine with the production `DATABASE_URL`, or configure a release command if the host supports it.

For Render/Railway, use the same environment variables and run `npm run build` then `npm run start`.

## Verification checklist after deploy

1. Open the live URL `/api/health` and confirm `{ "ok": true }`.
2. Open `/request-service`, submit a lead, and confirm `/dashboard` updates.
3. Confirm `/dashboard` uses the hosted database by submitting a lead and checking it persists after redeploy.
4. Sign in to `/test-tools` with `TEST_TOOLS_PASSWORD` and run a bulk lead test.
5. Simulate a payment webhook from `/test-tools` and confirm quota reset occurs once.
6. Run `npm run concurrency:test` with `CONCURRENCY_BASE_URL` set to the live URL.

## Secrets

Never commit `.env`. Production secrets (`DATABASE_URL`, `WEBHOOK_SECRET`, `TEST_TOOLS_PASSWORD`, `TEST_TOOLS_SESSION_SECRET`, `RESEND_API_KEY`) must be set in the hosting provider's environment settings.
