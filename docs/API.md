# API reference

All routes are under the Next.js app base URL. JSON responses are used unless noted otherwise.

## Health

### `GET /api/health`

Returns `{ "ok": true }`.

```bash
curl http://localhost:3000/api/health
```

## Leads

### `POST /api/leads`

Creates a lead and starts allocation.

Request body:

```json
{
  "customerName": "Asha Rao",
  "mobile": "+91 98765 43210",
  "city": "Pune",
  "serviceId": 1,
  "description": "Need help with Service 1"
}
```

Success `201`:

```json
{
  "id": 12,
  "status": "ASSIGNED",
  "reason": null,
  "providerIds": [1, 2, 3]
}
```

`status` may be `ASSIGNED` or `PENDING_ALLOCATION`. For pending leads, `reason` explains why allocation did not complete.

Errors:

- `400` invalid JSON, validation failure, or invalid Indian mobile number.
- `409` duplicate `(mobile, serviceId)` lead.
- `500` unexpected server error.

```bash
curl -X POST http://localhost:3000/api/leads \
  -H "Content-Type: application/json" \
  -d '{"customerName":"Asha Rao","mobile":"9876543210","city":"Pune","serviceId":1,"description":"Need help"}'
```

## Dashboard data

### `GET /api/providers`

Returns provider shells for the dashboard plus `pendingAllocations`, the count of leads still waiting for allocation (`RECEIVED` or `PENDING_ALLOCATION`).

```bash
curl http://localhost:3000/api/providers
```

### `GET /api/providers/{id}/leads?page=1&q=pune&serviceId=1`

Returns provider stats plus a server-side paginated lead list.

Query params:

- `page` — positive integer, default `1`.
- `q` — case-insensitive search over customer name, mobile, and city.
- `serviceId` — optional service filter.

Errors:

- `400` invalid provider id.
- `404` provider not found.

```bash
curl "http://localhost:3000/api/providers/1/leads?page=1&q=pune&serviceId=1"
```

## Live updates

### `GET /api/assignments/latest`

Returns `{ "lastId": number }`, the highest `LeadAssignment.id` currently in the database.

### `GET /api/assignments/after?afterId=123`

Returns up to 100 assignments with `id > afterId`, ordered by id ascending. Used by the dashboard polling fallback.

### `GET /api/stream`

Server-Sent Events stream. Emits `lead-assigned` events with `id`, `event`, and `data`. The server reads new `LeadAssignment` rows from PostgreSQL every second and sends a heartbeat comment periodically. `maxDuration` is 60 seconds; clients should reconnect with `Last-Event-ID`.

```bash
curl -N http://localhost:3000/api/stream
```

## Subscriptions

### `POST /api/subscribe`

Creates a `PENDING` subscription and `PENDING` payment for a provider.

Request body:

```json
{ "providerId": 1 }
```

Success `201`:

```json
{
  "subscriptionId": 4,
  "paymentId": 4,
  "gatewayPaymentId": "pay_...",
  "amount": 49900,
  "status": "PENDING"
}
```

Errors:

- `400` invalid body.
- `404` provider not found.

The frontend must never treat this response as activation. Only a valid payment webhook activates the subscription.

## Payment webhook

### `POST /api/webhook/payment-success`

Simulated payment gateway callback.

Headers:

- `x-signature` — lowercase hex HMAC-SHA256 of the exact raw request body using `WEBHOOK_SECRET`.

Body:

```json
{
  "eventId": "evt_123",
  "gatewayPaymentId": "pay_...",
  "status": "success",
  "timestamp": 1766400000000
}
```

`status` is `success` or `failed`. `timestamp` may be epoch milliseconds or an ISO-8601 string and must be within five minutes of server time.

Responses:

- `200` `{ "ok": true, "status": "success" }` or `{ "ok": true, "status": "failed" }`
- `200` `{ "duplicate": true }` for a repeated `eventId`
- `200` `{ "ok": true, "alreadyProcessed": true }` for a different event id against an already-active payment
- `400` invalid JSON/payload or stale timestamp
- `401` missing/invalid signature
- `404` unknown `gatewayPaymentId`
- `500` webhook secret missing or processing failure

Signature example:

```bash
BODY='{"eventId":"evt_123","gatewayPaymentId":"pay_...","status":"success","timestamp":1766400000000}'
SIGNATURE=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$WEBHOOK_SECRET" | awk '{print $2}')
curl -X POST http://localhost:3000/api/webhook/payment-success \
  -H "Content-Type: application/json" \
  -H "x-signature: $SIGNATURE" \
  -d "$BODY"
```

See `docs/WEBHOOK_SECURITY.md` for the security model.

## Protected test tools

`/test-tools` and `/api/test-tools/*` require a signed admin cookie obtained from `POST /api/test-tools/login`.

### `POST /api/test-tools/login`

Body: `{ "password": "..." }`. Returns `200 { "ok": true }` and sets the `prowider_admin` cookie.

### `POST /api/test-tools/logout`

Clears the admin cookie.

### `GET /api/test-tools/status`

Returns provider quota/subscription summaries, notification counts, pending allocation count, and the forced-failure flag.

### `GET /api/test-tools/pending`

Returns pending allocations ordered by arrival.

### `POST /api/test-tools/lead`

Creates a test lead with a unique random Indian mobile. Optional body: `{ "serviceId": 1, "customerName": "...", "city": "..." }`.

### `POST /api/test-tools/subscribe`

Same behavior as `/api/subscribe`, protected for test use.

### `POST /api/test-tools/simulate-webhook`

Signs and processes a webhook server-side so `WEBHOOK_SECRET` is never sent to the browser. Body:

```json
{
  "gatewayPaymentId": "pay_...",
  "status": "success",
  "eventId": "evt_optional",
  "signatureMode": "valid"
}
```

`signatureMode` may be `valid` or `invalid`.

### `POST /api/test-tools/retry-pending`

Retries pending allocations in arrival order.

### `POST /api/test-tools/retry-notifications`

Retries failed notifications without creating new assignments.

### `POST /api/test-tools/providers`

Body: `{ "providerId": 1, "isActive": false }` toggles provider activity.

### `POST /api/test-tools/notification-failure`

Body: `{ "enabled": true }` toggles forced notification failure.

### `POST /api/test-tools/reset`

Deletes demo data and reseeds services, providers, mappings, and current-month quotas. Requires client-side confirmation in the UI.
