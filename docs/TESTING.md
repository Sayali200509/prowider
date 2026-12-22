# Manual testing guide

Run the app with `npm run dev` after `npm run db:migrate:deploy` and `npm run db:seed`. Use `/test-tools` for destructive or repeated tests.

## Form and validation

1. Open `/request-service`.
2. Submit with empty fields; confirm inline errors are linked with `aria-describedby` and focus moves to the first invalid field.
3. Submit a valid enquiry; confirm a confirmation message appears and the lead is created.
4. Submit the same mobile for the same service again; confirm `409` duplicate message.
5. Submit the same mobile for a different service; confirm it is accepted.
6. Try invalid mobiles (`1234567890`, `987654321`, letters); confirm `400` invalid mobile.

## Distribution rules

1. Submit Service 1; confirm providers include Provider 1 plus two of Providers 2/3/4.
2. Submit Service 2; confirm Provider 5 plus two of Providers 6/7/8.
3. Submit Service 3; confirm Providers 1 and 4 plus one from the remaining pool.
4. Confirm every assigned lead has exactly three distinct providers.

## Fairness and restart persistence

1. Submit several Service 1 leads.
2. Check `/dashboard`; Providers 2, 3, and 4 should rotate rather than always picking the same providers.
3. Restart the dev server and submit another Service 1 lead; rotation should continue from the persisted `RotationState` row, not reset.

## Quotas and pending allocation

1. In `/test-tools`, generate leads until a mandatory provider reaches 10 used leads for the month.
2. Submit another lead for that service; confirm status `PENDING_ALLOCATION` and a readable reason such as `Provider 1 quota exhausted`.
3. Confirm the pending lead has no assignments.
4. Click `Retry pending`; after freeing quota or month rollover, pending leads should allocate atomically.

## Inactive providers

1. In `/test-tools`, deactivate Provider 2.
2. Submit Service 1 leads; Provider 2 should receive nothing while Providers 3/4 continue rotating.
3. Deactivate Provider 1 and submit Service 1; lead should become `PENDING_ALLOCATION` with `Provider 1 is inactive`.

## Simultaneous submissions

1. With the app running, run `npm run concurrency:test`.
2. Confirm the report shows no duplicate leads/assignments, no provider over quota, no half-assigned leads, and duplicate mobile+service rejected with `409`.

## Live dashboard

1. Open `/dashboard` in one browser tab.
2. Submit a lead from `/request-service` in another tab.
3. Confirm the dashboard updates without refresh: new lead appears, counts/quota change, and an aria-live announcement is made.
4. If SSE is unavailable, confirm polling fallback updates within about 3 seconds.

## Subscriptions and webhooks

1. `POST /api/subscribe` with `{ "providerId": 1 }`; confirm a `PENDING` subscription/payment and `gatewayPaymentId`.
2. In `/test-tools`, simulate a successful payment; confirm subscription becomes `ACTIVE` and current-month quota `used` resets to `0`.
3. Simulate the same webhook event again; confirm `{ "duplicate": true }` and no second quota reset.
4. Simulate a different success event for the same payment; confirm `alreadyProcessed` and no quota reset.
5. Simulate failed payment; confirm payment/subscription `FAILED` and nothing activates.
6. Simulate invalid signature; confirm `401` and `PaymentEvent.signatureValid=false`.

## Notification retry

1. Enable forced notification failure in `/test-tools`.
2. Submit a lead; assignments remain, notifications become `FAILED` with `attempts`/`lastError`.
3. Disable forced failure and click `Retry failed notifications`; notifications become `SENT` and no new assignments are created.

## Reset

1. In `/test-tools`, click `Reset demo data` and confirm.
2. Confirm leads, assignments, notifications, payments, subscriptions, quotas, rotation state, and settings are reset, then services/providers/mappings/current-month quotas are reseeded.

## Automated tests

```bash
npm run lint
npm run typecheck
npm test
npm run concurrency:test
```

Database integration tests require `TEST_DATABASE_URL` and run against real PostgreSQL.
