import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db";
import { SUBSCRIPTION_AMOUNT_PAISE } from "@/lib/config";

export class ProviderNotFoundError extends Error {
  constructor() {
    super("Provider not found");
    this.name = "ProviderNotFoundError";
  }
}

export interface CreatedSubscription {
  subscriptionId: number;
  paymentId: number;
  gatewayPaymentId: string;
  amount: number;
  status: "PENDING";
}

export async function createSubscription(
  providerId: number,
): Promise<CreatedSubscription> {
  const provider = await prisma.provider.findUnique({
    where: { id: providerId },
    select: { id: true },
  });

  if (!provider) {
    throw new ProviderNotFoundError();
  }

  const subscription = await prisma.subscription.create({
    data: { providerId, status: "PENDING" },
  });

  const payment = await prisma.payment.create({
    data: {
      subscriptionId: subscription.id,
      providerId,
      gatewayPaymentId: `pay_${randomUUID()}`,
      amount: SUBSCRIPTION_AMOUNT_PAISE,
      status: "PENDING",
    },
  });

  return {
    subscriptionId: subscription.id,
    paymentId: payment.id,
    gatewayPaymentId: payment.gatewayPaymentId,
    amount: payment.amount,
    status: "PENDING",
  };
}
