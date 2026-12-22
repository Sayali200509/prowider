import { createHmac, randomUUID } from "node:crypto";
import { z } from "zod";
import { handlePaymentWebhook } from "@/lib/payments/webhook";

const schema = z.object({
  gatewayPaymentId: z.string().min(1),
  status: z.enum(["success", "failed"]),
  eventId: z.string().min(1).optional(),
  signatureMode: z.enum(["valid", "invalid"]).default("valid"),
});

export async function POST(request: Request) {
  const secret = process.env.WEBHOOK_SECRET;
  if (!secret) {
    return Response.json(
      { error: "WEBHOOK_SECRET is not configured" },
      { status: 500 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid request", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const payload = {
    eventId: parsed.data.eventId ?? `evt_${randomUUID()}`,
    gatewayPaymentId: parsed.data.gatewayPaymentId,
    status: parsed.data.status,
    timestamp: Date.now(),
  };
  const rawBody = JSON.stringify(payload);
  const signature =
    parsed.data.signatureMode === "invalid"
      ? "invalid-signature"
      : createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");

  const result = await handlePaymentWebhook({
    rawBody,
    signatureHeader: signature,
  });
  return Response.json(result.body, { status: result.httpStatus });
}
