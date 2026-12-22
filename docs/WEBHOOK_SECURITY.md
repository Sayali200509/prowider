# Webhook security

`POST /api/webhook/payment-success` simulates a payment gateway callback. It is protected by signature verification, timestamp validation, and event idempotency.

## Signature verification

The sender computes:

```text
HMAC-SHA256(rawRequestBody, WEBHOOK_SECRET)
```

and sends the lowercase hex digest in the `x-signature` header. The server recomputes the HMAC over the exact raw request body and compares it with `crypto.timingSafeEqual` after checking lengths. Missing or invalid signatures return `401`.

Every attempt is recorded in `PaymentEvent` with `signatureValid=false` and an outcome such as `invalid_signature`, `invalid_payload`, or `invalid_json`.

The webhook secret must never be sent to the browser. `/test-tools` payment simulations call protected server routes that sign the payload server-side.

## Timestamp window

The body must include `timestamp` as epoch milliseconds or an ISO-8601 string. Timestamps more than five minutes away from server time are rejected with `400` and recorded as `stale_timestamp`.

## Idempotency

`PaymentEvent.eventId` is unique. The handler inserts the event row before applying payment changes:

- If the insert hits the unique constraint, the handler returns `200 { "duplicate": true }` and changes nothing.
- A valid success webhook marks `Payment.status = SUCCESS`, `Subscription.status = ACTIVE`, sets `activatedAt`, and resets the provider's current-month quota to `used = 0` in one transaction.
- If a different `eventId` arrives for a payment that is already `SUCCESS` and whose subscription is already `ACTIVE`, the handler returns `alreadyProcessed` and does not reset quota again.
- A failed webhook marks payment/subscription `FAILED` and never activates or resets quota.

## Payload validation

The body is validated with Zod: `eventId` and `gatewayPaymentId` are required strings, `status` must be `success` or `failed`, and `timestamp` must be a number or string. Invalid payloads are recorded and rejected with `400`.

## Audit trail

`PaymentEvent` stores `eventId`, `gatewayPaymentId`, `type`, `signatureValid`, `rawPayload`, `receivedAt`, `processedAt`, and `outcome`, providing a complete history for debugging duplicate, invalid, stale, and failed webhook attempts.
