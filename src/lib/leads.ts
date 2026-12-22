import { Prisma } from "@prisma/client";
import { allocateLead } from "@/lib/allocation/service";
import { prisma } from "@/lib/db";
import { processNotificationIds } from "@/lib/notifications/process";
import type { CreateLeadInput } from "@/lib/validation/leads";

export class DuplicateLeadError extends Error {
  constructor() {
    super("A lead for this mobile number and service already exists.");
    this.name = "DuplicateLeadError";
  }
}

export interface CreatedLeadResult {
  id: number;
  status: "ASSIGNED" | "PENDING_ALLOCATION";
  reason: string | null;
  providerIds: number[];
}

export async function createLeadRecord(
  input: CreateLeadInput,
): Promise<CreatedLeadResult> {
  let lead;

  try {
    lead = await prisma.lead.create({
      data: {
        customerName: input.customerName,
        mobile: input.mobile,
        city: input.city,
        serviceId: input.serviceId,
        description: input.description?.trim()
          ? input.description.trim()
          : null,
      },
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new DuplicateLeadError();
    }
    throw error;
  }

  const allocation = await allocateLead(lead.id);

  if (
    allocation.status === "ASSIGNED" &&
    allocation.notificationIds.length > 0
  ) {
    await processNotificationIds(allocation.notificationIds);
  }

  return {
    id: lead.id,
    status:
      allocation.status === "ALREADY_ASSIGNED" ? "ASSIGNED" : allocation.status,
    reason: allocation.reason,
    providerIds: allocation.providerIds,
  };
}
