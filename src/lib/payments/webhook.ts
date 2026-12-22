import { createHash, createHmac, timingSafeEqual } from "node:crypto";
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

function hashPayload(rawBody: string): string {
  return createHash("sha256")
    .update(rawBody, "utf8")
    .digest("hex")
    .slice(0, 32);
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

async function recordPaymentEvent(input: {
  eventId: string;
  gatewayPaymentId: string;
  type: string;
  signatureValid: boolean;
  rawPayload: string;
  outcome?: string | null;
}): Promise<boolean> {
  try {
    await prisma.paymentEvent.create({
      data: {
        eventId: input.eventId,
        gatewayPaymentId: input.gatewayPaymentId,
        type: input.type,
        signatureValid: input.signatureValid,
        rawPayload: input.rawPayload,
        outcome: input.outcome ?? null,
      },
    });
    return true;
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return false;
    }
    throw error;
  }
}

async function markPaymentEvent(
  eventId: string,
  outcome: string,
): Promise<void> {
  await prisma.paymentEvent.update({
    where: { eventId },
    data: { processedAt: new Date(), outcome },
  });
}

async function processSuccessfulPayment(payment: {
  id: number;
  subscriptionId: number;
  providerId: number;
  subscription: { activatedAt: Date | null };
  provider: { monthlyQuota: number };
}): Promise<void> {
  const monthKey = currentMonthKey();

  await prisma.$transaction(
    async (tx) => {
      await tx.payment.update({
        where: { id: payment.id },
        data: { status: "SUCCESS" },
      });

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
    },
    { timeout: 30000, maxWait: 30000 },
  );
}

async function processFailedPayment(
  paymentId: number,
  subscriptionId: number,
): Promise<void> {
  await prisma.$transaction(
    async (tx) => {
      await tx.payment.update({
        where: { id: paymentId },
        data: { status: "FAILED" },
      });

      await tx.subscription.update({
        where: { id: subscriptionId },
        data: { status: "FAILED" },
      });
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
  const fallbackEventId = `invalid-${hashPayload(input.rawBody)}`;

  let jsonBody: unknown;
  try {
    jsonBody = JSON.parse(input.rawBody);
  } catch {
    await recordPaymentEvent({
      eventId: fallbackEventId,
      gatewayPaymentId: "unknown",
      type: "payment.invalid_json",
      signatureValid,
      rawPayload: input.rawBody,
      outcome: "invalid_json",
    });
    return { httpStatus: 400, body: { error: "Invalid JSON body" } };
  }

  const parsed = webhookBodySchema.safeParse(jsonBody);
  const eventId = parsed.success ? parsed.data.eventId : fallbackEventId;
  const gatewayPaymentId = parsed.success
    ? parsed.data.gatewayPaymentId
    : "unknown";
  const status = parsed.success ? parsed.data.status : undefined;

  if (!signatureValid) {
    await recordPaymentEvent({
      eventId,
      gatewayPaymentId,
      type: eventTypeForStatus(status),
      signatureValid: false,
      rawPayload: input.rawBody,
      outcome: "invalid_signature",
    });
    return { httpStatus: 401, body: { error: "Invalid signature" } };
  }

  if (!parsed.success) {
    await recordPaymentEvent({
      eventId,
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
    await recordPaymentEvent({
      eventId: body.eventId,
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

  const inserted = await recordPaymentEvent({
    eventId: body.eventId,
    gatewayPaymentId: body.gatewayPaymentId,
    type: eventTypeForStatus(body.status),
    signatureValid: true,
    rawPayload: input.rawBody,
  });

  if (!inserted) {
    return { httpStatus: 200, body: { duplicate: true } };
  }

  const payment = await prisma.payment.findUnique({
    where: { gatewayPaymentId: body.gatewayPaymentId },
    include: {
      subscription: { select: { id: true, status: true, activatedAt: true } },
      provider: { select: { id: true, monthlyQuota: true } },
    },
  });

  if (!payment) {
    await markPaymentEvent(body.eventId, "payment_not_found");
    return { httpStatus: 404, body: { error: "Payment not found" } };
  }

  if (
    payment.status === "SUCCESS" &&
    payment.subscription.status === "ACTIVE"
  ) {
    await markPaymentEvent(body.eventId, "already_processed");
    return { httpStatus: 200, body: { ok: true, alreadyProcessed: true } };
  }

  try {
    if (body.status === "success") {
      await processSuccessfulPayment({
        id: payment.id,
        subscriptionId: payment.subscriptionId,
        providerId: payment.providerId,
        subscription: payment.subscription,
        provider: payment.provider,
      });
      await markPaymentEvent(body.eventId, "success");
      return { httpStatus: 200, body: { ok: true, status: "success" } };
    }

    await processFailedPayment(payment.id, payment.subscriptionId);
    await markPaymentEvent(body.eventId, "failed_payment");
    return { httpStatus: 200, body: { ok: true, status: "failed" } };
  } catch {
    await markPaymentEvent(body.eventId, "error").catch(() => undefined);
    return { httpStatus: 500, body: { error: "Webhook processing failed" } };
  }
}
