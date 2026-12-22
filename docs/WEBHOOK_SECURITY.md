# Webhook security

`POST /api/webhook/payment-success` simulates a payment gateway callback. It is protected by signature verification, timestamp validation, and event idempotency.

## Signature verification

The sender computes:

```text
HMAC-SHA256(rawRequestBody, WEBHOOK_SECRET)
```

and sends the lowercase hex digest in the `x-signature` header. The server recomputes the HMAC over the exact raw request body and compares it with `crypto.timingSafeEqual` after checking lengths. Missing or invalid signatures return `401`.

Rejected attempts are still recorded in `PaymentEvent`, but under a generated `rejected-<uuid>` event ID rather than the client-supplied `eventId`. This prevents a bad signature or stale timestamp from blocking a later valid webhook that reuses the same `eventId`. Outcomes include `invalid_signature`, `invalid_payload`, `invalid_json`, and `stale_timestamp`.

The webhook secret must never be sent to the browser. `/test-tools` payment simulations call protected server routes that sign the payload server-side.

## Timestamp window

The body must include `timestamp` as epoch milliseconds or an ISO-8601 string. Timestamps more than five minutes away from server time are rejected with `400`, recorded under a generated rejected ID, and do not consume the client `eventId`.

## Idempotency and atomic processing

`PaymentEvent.eventId` is unique for accepted events. For a valid, fresh, correctly signed event the handler inserts the `PaymentEvent` row and applies the payment change in the same transaction:

- If the insert hits the unique constraint, the transaction rolls back and the handler returns `200 { "duplicate": true }` with no payment changes.
- If processing fails, the whole transaction rolls back, so the gateway can retry the same `eventId` instead of being told it is a duplicate while the payment is still `PENDING`.
- A success webhook first tries `Payment.status: { not: "SUCCESS" } -> SUCCESS` with `updateMany`. Only when exactly one row changes does it activate the subscription and reset the provider's current-month quota to `used = 0`. A second success event for the same payment returns `alreadyProcessed` and never resets quota again, even when it arrives concurrently with a different `eventId`.
- A failed webhook uses the same guard: it only marks payment/subscription `FAILED` if the payment is not already `SUCCESS`.
- Unknown `gatewayPaymentId` values are recorded with outcome `payment_not_found` and return `404`.

## Payload validation

The body is validated with Zod: `eventId` and `gatewayPaymentId` are required strings, `status` must be `success` or `failed`, and `timestamp` must be a number or string. Invalid payloads are recorded under a generated rejected ID and rejected with `400`.

## Audit trail

`PaymentEvent` stores `eventId`, `gatewayPaymentId`, `type`, `signatureValid`, `rawPayload`, `receivedAt`, `processedAt`, and `outcome`, providing a complete history for debugging duplicate, invalid, stale, and failed webhook attempts.
