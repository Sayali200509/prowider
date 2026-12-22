# Architecture

## Request flow

1. `POST /api/leads` validates input with Zod, normalizes the mobile number to a 10-digit Indian mobile, and creates the `Lead` row in its own transaction.
2. The unique index `(mobile, serviceId)` rejects duplicates; Prisma `P2002` becomes HTTP `409`.
3. `allocateLead(leadId)` runs in a second transaction using a decide-then-write strategy.
4. If allocation succeeds, three `LeadAssignment` rows and three `Notification` rows (`PENDING`) are committed together. Notifications are sent only after commit.
5. `/api/stream` reads committed `LeadAssignment` rows by incrementing id and pushes `lead-assigned` events to dashboards.

## Allocation rules

Every lead goes to exactly three distinct providers:

| Service   | Mandatory providers | Remaining pool             | Pool picks |
| --------- | ------------------- | -------------------------- | ---------- |
| Service 1 | Provider 1          | Providers 2, 3, 4          | 2          |
| Service 2 | Provider 5          | Providers 6, 7, 8          | 2          |
| Service 3 | Providers 1 and 4   | Providers 2, 3, 5, 6, 7, 8 | 1          |

A provider is eligible only when `isActive = true` and current-month `used < quotaLimit`. Quotas are counted per calendar month in `Asia/Kolkata` (`monthKey = YYYY-MM`).

If any mandatory provider is inactive/out of quota, or the pool cannot supply enough eligible providers, the lead becomes `PENDING_ALLOCATION` with a readable reason and receives no assignments. Leads left as `RECEIVED` by a crashed allocation are also recoverable: pending retries process both `PENDING_ALLOCATION` and `RECEIVED` leads in arrival order with the same all-or-nothing rule.

## Transaction and locking strategy

`allocateLead` runs inside `prisma.$transaction`:

1. Load the lead and allocation rule.
2. Lock the `RotationState` row for `service:{serviceId}:pool` with `SELECT ... FOR UPDATE`.
3. Ensure current-month `ProviderQuota` rows exist for candidate providers, upserting in ascending provider-id order.
4. Lock candidate `ProviderQuota` rows joined to `Provider` with `SELECT ... FOR UPDATE OF pq`, ordered by `providerId ASC`.
5. Compute eligibility, mandatory-provider validity, and pool selection in code.
6. If all three providers are available, run guarded atomic quota increments, create assignments and notification outbox rows, update the rotation pointer, and mark the lead `ASSIGNED`.
7. Otherwise mark the lead `PENDING_ALLOCATION` and write nothing else.

Lock ordering is consistent: rotation first for the service pool, then quota rows by provider id. This avoids deadlocks between services that share providers. The guarded `UPDATE ... WHERE used < quotaLimit` plus the database `CHECK (used >= 0 AND used <= quotaLimit)` prevents over-quota even if locking were bypassed.

## Rotation method

`RotationState.lastIndex` stores the index of the last selected provider in the fixed pool array. Allocation starts at `lastIndex + 1`, scans the pool in order, skips inactive/out-of-quota providers, and collects the required number of eligible providers. The pointer is updated to the last selected index only when the full allocation succeeds. Because the pointer lives in PostgreSQL, rotation survives restarts and works across serverless instances.

## Notification outbox

Assignments and `Notification` rows are created in the same transaction. Email is never sent inside the transaction. After commit, `processNotificationIds` loads pending/failed notifications and sends them through the configured driver.

Drivers:

- `console`: logs the message and marks `SENT`.
- `resend`: calls the Resend HTTP API when `NOTIFICATION_MODE=resend` and `RESEND_API_KEY` is set.

`NOTIFICATION_OVERRIDE_TO` redirects all email to one address for demos. `FORCE_NOTIFICATION_FAILURE=true` or the `/test-tools` toggle forces failures; failures are stored as `FAILED` with `attempts` and `lastError`. `/api/test-tools/retry-notifications` retries `FAILED` notifications and also recovers notifications still stuck in `PENDING`, without creating assignments.

## Realtime updates

`/api/stream` is a Server-Sent Events route. It keeps an in-memory cursor per connection but reads new rows from PostgreSQL by `LeadAssignment.id`, so it works across serverless instances and reconnects with `Last-Event-ID`. It emits `lead-assigned` events containing provider and lead details.

The dashboard client:

- Uses `EventSource` when available.
- Falls back to polling `/api/assignments/after?afterId=` every 3 seconds if the stream cannot connect.
- Announces new leads in an `aria-live="polite"` region.

## Payments

`POST /api/subscribe` creates a `PENDING` subscription and payment with a unique `gatewayPaymentId`. `POST /api/webhook/payment-success` verifies an HMAC-SHA256 signature over the raw body, enforces a five-minute timestamp window, and records rejected attempts under generated `rejected-*` event IDs so they cannot block a later valid event. Accepted events insert `PaymentEvent` and apply payment changes in one transaction; `eventId` uniqueness provides idempotency, and a guarded `updateMany` ensures quota is reset only on the first successful transition to `SUCCESS`.

## Protection

`/test-tools` and `/api/test-tools/*` are protected by `src/proxy.ts`. Login sets an `httpOnly`, `SameSite=Lax` cookie containing an expiry and HMAC signature. The webhook secret is never exposed to the browser; test-tools payment simulations are signed by protected server routes.
