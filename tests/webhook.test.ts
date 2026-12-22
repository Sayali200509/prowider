import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { createSubscription } from "@/lib/payments/service";
import { handlePaymentWebhook } from "@/lib/payments/webhook";
import { currentMonthKey } from "@/lib/time";
import { RUN_DB_TESTS, resetTestDatabase } from "./helpers";

function sign(rawBody: string): string {
  return createHmac("sha256", process.env.WEBHOOK_SECRET ?? "")
    .update(rawBody, "utf8")
    .digest("hex");
}

async function sendWebhook(
  body: Record<string, unknown>,
  signatureMode: "valid" | "invalid" = "valid",
) {
  const rawBody = JSON.stringify(body);
  const signature =
    signatureMode === "invalid" ? "invalid-signature" : sign(rawBody);
  return handlePaymentWebhook({ rawBody, signatureHeader: signature });
}

describe.skipIf(!RUN_DB_TESTS)("payment webhook", () => {
  beforeEach(async () => {
    await resetTestDatabase();
  });

  it("activates subscription and resets quota once for a valid success webhook", async () => {
    const subscription = await createSubscription(1);
    const monthKey = currentMonthKey();

    await prisma.providerQuota.update({
      where: { providerId_monthKey: { providerId: 1, monthKey } },
      data: { used: 7 },
    });

    const first = await sendWebhook({
      eventId: "evt_success_1",
      gatewayPaymentId: subscription.gatewayPaymentId,
      status: "success",
      timestamp: Date.now(),
    });

    expect(first.httpStatus).toBe(200);
    expect(first.body).toMatchObject({ ok: true, status: "success" });

    const payment = await prisma.payment.findUnique({
      where: { gatewayPaymentId: subscription.gatewayPaymentId },
      include: { subscription: true },
    });
    expect(payment?.status).toBe("SUCCESS");
    expect(payment?.subscription.status).toBe("ACTIVE");
    expect(payment?.subscription.activatedAt).not.toBeNull();

    const quota = await prisma.providerQuota.findUnique({
      where: { providerId_monthKey: { providerId: 1, monthKey } },
    });
    expect(quota?.used).toBe(0);

    await prisma.providerQuota.update({
      where: { providerId_monthKey: { providerId: 1, monthKey } },
      data: { used: 5 },
    });

    const second = await sendWebhook({
      eventId: "evt_success_2",
      gatewayPaymentId: subscription.gatewayPaymentId,
      status: "success",
      timestamp: Date.now(),
    });

    expect(second.httpStatus).toBe(200);
    expect(second.body).toMatchObject({ ok: true, alreadyProcessed: true });

    const quotaAfter = await prisma.providerQuota.findUnique({
      where: { providerId_monthKey: { providerId: 1, monthKey } },
    });
    expect(quotaAfter?.used).toBe(5);
  });

  it("returns duplicate for a repeated eventId and changes nothing", async () => {
    const subscription = await createSubscription(2);
    const body = {
      eventId: "evt_duplicate",
      gatewayPaymentId: subscription.gatewayPaymentId,
      status: "success",
      timestamp: Date.now(),
    };

    const first = await sendWebhook(body);
    const second = await sendWebhook(body);

    expect(first.httpStatus).toBe(200);
    expect(second.httpStatus).toBe(200);
    expect(second.body).toEqual({ duplicate: true });

    const events = await prisma.paymentEvent.findMany({
      where: { eventId: "evt_duplicate" },
    });
    expect(events).toHaveLength(1);
  });

  it("rejects invalid signatures and records the attempt", async () => {
    const subscription = await createSubscription(3);
    const result = await sendWebhook(
      {
        eventId: "evt_invalid_signature",
        gatewayPaymentId: subscription.gatewayPaymentId,
        status: "success",
        timestamp: Date.now(),
      },
      "invalid",
    );

    expect(result.httpStatus).toBe(401);

    const rejected = await prisma.paymentEvent.findFirst({
      where: {
        gatewayPaymentId: subscription.gatewayPaymentId,
        outcome: "invalid_signature",
      },
    });
    expect(rejected?.signatureValid).toBe(false);
    expect(rejected?.eventId).not.toBe("evt_invalid_signature");
    expect(rejected?.eventId.startsWith("rejected-")).toBe(true);

    const payment = await prisma.payment.findUnique({
      where: { gatewayPaymentId: subscription.gatewayPaymentId },
    });
    expect(payment?.status).toBe("PENDING");

    const valid = await sendWebhook({
      eventId: "evt_invalid_signature",
      gatewayPaymentId: subscription.gatewayPaymentId,
      status: "success",
      timestamp: Date.now(),
    });
    expect(valid.httpStatus).toBe(200);
    expect(valid.body).toMatchObject({ ok: true, status: "success" });
  });

  it("marks failed payments without activating or resetting quota", async () => {
    const subscription = await createSubscription(4);
    const monthKey = currentMonthKey();

    await prisma.providerQuota.update({
      where: { providerId_monthKey: { providerId: 4, monthKey } },
      data: { used: 3 },
    });

    const result = await sendWebhook({
      eventId: "evt_failed",
      gatewayPaymentId: subscription.gatewayPaymentId,
      status: "failed",
      timestamp: Date.now(),
    });

    expect(result.httpStatus).toBe(200);
    expect(result.body).toMatchObject({ ok: true, status: "failed" });

    const payment = await prisma.payment.findUnique({
      where: { gatewayPaymentId: subscription.gatewayPaymentId },
      include: { subscription: true },
    });
    expect(payment?.status).toBe("FAILED");
    expect(payment?.subscription.status).toBe("FAILED");
    expect(payment?.subscription.activatedAt).toBeNull();

    const quota = await prisma.providerQuota.findUnique({
      where: { providerId_monthKey: { providerId: 4, monthKey } },
    });
    expect(quota?.used).toBe(3);
  });

  it("rejects stale timestamps", async () => {
    const subscription = await createSubscription(5);
    const result = await sendWebhook({
      eventId: "evt_stale",
      gatewayPaymentId: subscription.gatewayPaymentId,
      status: "success",
      timestamp: Date.now() - 10 * 60 * 1000,
    });

    expect(result.httpStatus).toBe(400);

    const rejected = await prisma.paymentEvent.findFirst({
      where: {
        gatewayPaymentId: subscription.gatewayPaymentId,
        outcome: "stale_timestamp",
      },
    });
    expect(rejected?.signatureValid).toBe(true);
    expect(rejected?.eventId).not.toBe("evt_stale");
    expect(rejected?.eventId.startsWith("rejected-")).toBe(true);

    const payment = await prisma.payment.findUnique({
      where: { gatewayPaymentId: subscription.gatewayPaymentId },
    });
    expect(payment?.status).toBe("PENDING");

    const valid = await sendWebhook({
      eventId: "evt_stale",
      gatewayPaymentId: subscription.gatewayPaymentId,
      status: "success",
      timestamp: Date.now(),
    });
    expect(valid.httpStatus).toBe(200);
    expect(valid.body).toMatchObject({ ok: true, status: "success" });
  });
});
