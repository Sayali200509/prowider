import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import {
  MONTHLY_QUOTA_DEFAULT,
  WEBHOOK_TIMESTAMP_TOLERANCE_MS,
} from "@/lib/config";
import { currentMonthKey } from "@/lib/time";

const webhookBodySchema = z.object({
  eventId: z.string().min(1),
  gatewayPaymentId: z.string().min(1),
  status: z.enum(["success", "failed"]),
  timestamp: z.union([z.number(), z.string()]),
});

type WebhookBody = z.infer<typeof webhookBodySchema>;

export interface WebhookResult {
  httpStatus: number;
  body: unknown;
}

type WebhookTransactionResult =
  | { kind: "not_found" }
  | { kind: "already_processed" }
  | { kind: "success" }
  | { kind: "failed" };

function verifySignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string,
): boolean {
  if (!signatureHeader) return false;

  const expected = createHmac("sha256", secret)
    .update(rawBody, "utf8")
    .digest("hex");
  const actual = signatureHeader.trim().toLowerCase();
  const expectedBuffer = Buffer.from(expected, "utf8");
  const actualBuffer = Buffer.from(actual, "utf8");

  return (
    expectedBuffer.length === actualBuffer.length &&
    timingSafeEqual(expectedBuffer, actualBuffer)
  );
}

function rejectedEventId(): string {
  return `rejected-${randomUUID()}`;
}

function extractGatewayPaymentId(value: unknown): string {
  if (
    typeof value === "object" &&
    value !== null &&
    "gatewayPaymentId" in value
  ) {
    const gatewayPaymentId = (value as { gatewayPaymentId?: unknown })
      .gatewayPaymentId;
    return typeof gatewayPaymentId === "string" && gatewayPaymentId.length > 0
      ? gatewayPaymentId
      : "unknown";
  }
  return "unknown";
}

function parseTimestamp(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? null : parsed;
  }
  return null;
}

function eventTypeForStatus(status: string | undefined): string {
  return status ? `payment.${status}` : "payment.unknown";
}

async function recordRejectedPaymentEvent(input: {
  gatewayPaymentId: string;
  type: string;
  signatureValid: boolean;
  rawPayload: string;
  outcome: string;
}): Promise<void> {
  await prisma.paymentEvent.create({
    data: {
      eventId: rejectedEventId(),
      gatewayPaymentId: input.gatewayPaymentId,
      type: input.type,
      signatureValid: input.signatureValid,
      rawPayload: input.rawPayload,
      outcome: input.outcome,
    },
  });
}

async function processPaymentEventInTransaction(
  body: WebhookBody,
  rawPayload: string,
): Promise<WebhookTransactionResult> {
  const monthKey = currentMonthKey();

  return prisma.$transaction(
    async (tx) => {
      await tx.paymentEvent.create({
        data: {
          eventId: body.eventId,
          gatewayPaymentId: body.gatewayPaymentId,
          type: eventTypeForStatus(body.status),
          signatureValid: true,
          rawPayload,
        },
      });

      const payment = await tx.payment.findUnique({
        where: { gatewayPaymentId: body.gatewayPaymentId },
        include: {
          subscription: {
            select: { id: true, status: true, activatedAt: true },
          },
          provider: { select: { id: true, monthlyQuota: true } },
        },
      });

      if (!payment) {
        await tx.paymentEvent.update({
          where: { eventId: body.eventId },
          data: { processedAt: new Date(), outcome: "payment_not_found" },
        });
        return { kind: "not_found" };
      }

      const transitioned = await tx.payment.updateMany({
        where: { id: payment.id, status: { not: "SUCCESS" } },
        data: { status: body.status === "success" ? "SUCCESS" : "FAILED" },
      });

      if (transitioned.count !== 1) {
        await tx.paymentEvent.update({
          where: { eventId: body.eventId },
          data: { processedAt: new Date(), outcome: "already_processed" },
        });
        return { kind: "already_processed" };
      }

      if (body.status === "success") {
        await tx.subscription.update({
          where: { id: payment.subscriptionId },
          data: {
            status: "ACTIVE",
            activatedAt: payment.subscription.activatedAt ?? new Date(),
          },
        });

        await tx.providerQuota.upsert({
          where: {
            providerId_monthKey: {
              providerId: payment.providerId,
              monthKey,
            },
          },
          update: { used: 0 },
          create: {
            providerId: payment.providerId,
            monthKey,
            quotaLimit: payment.provider.monthlyQuota || MONTHLY_QUOTA_DEFAULT,
            used: 0,
          },
        });

        await tx.paymentEvent.update({
          where: { eventId: body.eventId },
          data: { processedAt: new Date(), outcome: "success" },
        });
        return { kind: "success" };
      }

      await tx.subscription.update({
        where: { id: payment.subscriptionId },
        data: { status: "FAILED" },
      });

      await tx.paymentEvent.update({
        where: { eventId: body.eventId },
        data: { processedAt: new Date(), outcome: "failed_payment" },
      });
      return { kind: "failed" };
    },
    { timeout: 30000, maxWait: 30000 },
  );
}

export async function handlePaymentWebhook(input: {
  rawBody: string;
  signatureHeader: string | null;
}): Promise<WebhookResult> {
  const secret = process.env.WEBHOOK_SECRET;

  if (!secret) {
    return {
      httpStatus: 500,
      body: { error: "Webhook secret is not configured" },
    };
  }

  const signatureValid = verifySignature(
    input.rawBody,
    input.signatureHeader,
    secret,
  );

  let jsonBody: unknown;
  try {
    jsonBody = JSON.parse(input.rawBody);
  } catch {
    await recordRejectedPaymentEvent({
      gatewayPaymentId: "unknown",
      type: "payment.invalid_json",
      signatureValid,
      rawPayload: input.rawBody,
      outcome: "invalid_json",
    });
    return { httpStatus: 400, body: { error: "Invalid JSON body" } };
  }

  const parsed = webhookBodySchema.safeParse(jsonBody);
  const gatewayPaymentId = parsed.success
    ? parsed.data.gatewayPaymentId
    : extractGatewayPaymentId(jsonBody);
  const status = parsed.success ? parsed.data.status : undefined;

  if (!signatureValid) {
    await recordRejectedPaymentEvent({
      gatewayPaymentId,
      type: eventTypeForStatus(status),
      signatureValid: false,
      rawPayload: input.rawBody,
      outcome: "invalid_signature",
    });
    return { httpStatus: 401, body: { error: "Invalid signature" } };
  }

  if (!parsed.success) {
    await recordRejectedPaymentEvent({
      gatewayPaymentId,
      type: eventTypeForStatus(status),
      signatureValid: true,
      rawPayload: input.rawBody,
      outcome: "invalid_payload",
    });
    return {
      httpStatus: 400,
      body: { error: "Invalid webhook payload", issues: parsed.error.issues },
    };
  }

  const body: WebhookBody = parsed.data;
  const timestamp = parseTimestamp(body.timestamp);
  const now = Date.now();

  if (
    timestamp === null ||
    Math.abs(now - timestamp) > WEBHOOK_TIMESTAMP_TOLERANCE_MS
  ) {
    await recordRejectedPaymentEvent({
      gatewayPaymentId: body.gatewayPaymentId,
      type: eventTypeForStatus(body.status),
      signatureValid: true,
      rawPayload: input.rawBody,
      outcome: "stale_timestamp",
    });
    return {
      httpStatus: 400,
      body: { error: "Timestamp outside allowed window" },
    };
  }

  let result: WebhookTransactionResult;
  try {
    result = await processPaymentEventInTransaction(body, input.rawBody);
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return { httpStatus: 200, body: { duplicate: true } };
    }
    throw error;
  }

  if (result.kind === "not_found") {
    return { httpStatus: 404, body: { error: "Payment not found" } };
  }

  if (result.kind === "already_processed") {
    return { httpStatus: 200, body: { ok: true, alreadyProcessed: true } };
  }

  return {
    httpStatus: 200,
    body: {
      ok: true,
      status: result.kind === "success" ? "success" : "failed",
    },
  };
}
