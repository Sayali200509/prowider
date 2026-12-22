# Database design

Prowider uses PostgreSQL through Prisma. All application data lives in PostgreSQL; there is no JSON-file or in-memory application store.

## ER diagram

```mermaid
erDiagram
  Service ||--o{ ProviderService : offers
  Provider ||--o{ ProviderService : provides
  Service ||--o{ Lead : receives
  Lead ||--o{ LeadAssignment : assigned_to
  Provider ||--o{ LeadAssignment : receives
  LeadAssignment ||--o| Notification : notifies
  Provider ||--o{ ProviderQuota : has
  Provider ||--o{ Subscription : subscribes
  Subscription ||--o| Payment : paid_by
  Provider ||--o{ Payment : pays
  AppSetting ||--o{ AppSetting : stores_flags

  Service {
    int id PK
    string name UK
  }
  Provider {
    int id PK
    string name UK
    string email UK
    boolean isActive
    int monthlyQuota
  }
  ProviderService {
    int providerId PK,FK
    int serviceId PK,FK
  }
  Lead {
    int id PK
    string customerName
    string mobile
    string city
    int serviceId FK
    string description
    enum status
    string pendingReason
    datetime createdAt
  }
  LeadAssignment {
    int id PK
    int leadId FK
    int providerId FK
    datetime assignedAt
  }
  ProviderQuota {
    int id PK
    int providerId FK
    string monthKey
    int quotaLimit
    int used
  }
  RotationState {
    string poolKey PK
    int lastIndex
    datetime updatedAt
  }
  Notification {
    int id PK
    int assignmentId FK,UK
    string channel
    enum status
    int attempts
    string lastError
    datetime lastAttemptAt
    datetime createdAt
  }
  Subscription {
    int id PK
    int providerId FK
    enum status
    datetime createdAt
    datetime activatedAt
  }
  Payment {
    int id PK
    int subscriptionId FK,UK
    int providerId FK
    string gatewayPaymentId UK
    int amount
    enum status
    datetime createdAt
    datetime updatedAt
  }
  PaymentEvent {
    int id PK
    string eventId UK
    string gatewayPaymentId
    string type
    boolean signatureValid
    string rawPayload
    datetime receivedAt
    datetime processedAt
    string outcome
  }
  AppSetting {
    string key PK
    string value
    datetime updatedAt
  }
```

## Tables and guarantees

### `Service`

Catalog of the three services (`Service 1`, `Service 2`, `Service 3`). `name` is unique.

### `Provider`

The eight providers. `email` is used for notifications, `isActive` controls eligibility, and `monthlyQuota` is the default monthly lead quota.

### `ProviderService`

Many-to-many mapping between providers and services. Primary key `(providerId, serviceId)` prevents duplicate mappings.

### `Lead`

A customer enquiry. `mobile` is stored normalized as a 10-digit Indian mobile. Unique index `(mobile, serviceId)` enforces "same mobile cannot submit the same service twice" at the database level; the API catches Prisma `P2002` and returns `409`.

`status` is `RECEIVED`, `ASSIGNED`, or `PENDING_ALLOCATION`. `pendingReason` stores a readable reason when allocation cannot complete.

### `LeadAssignment`

Links a lead to a provider. Unique `(leadId, providerId)` prevents duplicate provider assignments for the same lead. Every assigned lead has exactly three assignment rows; pending leads have none.

### `ProviderQuota`

Monthly quota usage per provider. `monthKey` is `YYYY-MM` in `Asia/Kolkata` time. Unique `(providerId, monthKey)`.

The migration adds:

```sql
CHECK ("used" >= 0 AND "used" <= "quotaLimit")
```

Allocation increments `used` only through a guarded atomic update:

```sql
UPDATE "ProviderQuota"
SET "used" = "used" + 1
WHERE "providerId" = ? AND "monthKey" = ? AND "used" < "quotaLimit"
```

### `RotationState`

Persistent round-robin pointer per allocation pool (`service:{id}:pool`). `lastIndex` stores the pool-array index of the last selected provider, so rotation survives restarts and serverless instances.

### `Notification`

Outbox row created in the same transaction as lead assignments. `assignmentId` is unique, so each assignment has at most one notification. `status` moves `PENDING -> SENT | FAILED`; failures keep `attempts`, `lastError`, and `lastAttemptAt` for retry.

### `Subscription`

Provider subscription state: `PENDING`, `ACTIVE`, or `FAILED`. Only a valid payment webhook sets `ACTIVE` and `activatedAt`.

### `Payment`

One payment per subscription (`subscriptionId` unique). `gatewayPaymentId` is unique and is the webhook lookup key. `amount` is in paise.

### `PaymentEvent`

Webhook event history and idempotency guard. `eventId` is unique; the handler inserts the event before applying payment changes. `signatureValid`, `rawPayload`, `receivedAt`, `processedAt`, and `outcome` provide an audit trail.

### `AppSetting`

Small key/value table for durable runtime flags. Currently stores `notifications.forceFailure` for the test-tools failure toggle.
