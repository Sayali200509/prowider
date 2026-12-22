import { beforeEach, describe, expect, it } from "vitest";
import {
  allocateLead,
  retryPendingAllocations,
} from "@/lib/allocation/service";
import { prisma } from "@/lib/db";
import { createLeadRecord, DuplicateLeadError } from "@/lib/leads";
import { retryFailedNotifications } from "@/lib/notifications/process";
import { setForceNotificationFailure } from "@/lib/notifications/service";
import { currentMonthKey } from "@/lib/time";
import { RUN_DB_TESTS, resetTestDatabase, uniqueMobile } from "./helpers";

function leadInput(seed: number, serviceId: number) {
  return {
    customerName: `Test Customer ${seed}`,
    mobile: uniqueMobile(seed),
    city: "Test City",
    serviceId,
    description: "Integration test lead",
  };
}

describe.skipIf(!RUN_DB_TESTS)("database integration", () => {
  beforeEach(async () => {
    await resetTestDatabase();
  });

  it("rejects duplicate mobile+service but allows a different service", async () => {
    const first = await createLeadRecord(leadInput(1, 1));
    expect(first.status).toBe("ASSIGNED");

    await expect(createLeadRecord(leadInput(1, 1))).rejects.toBeInstanceOf(
      DuplicateLeadError,
    );

    const differentService = await createLeadRecord(leadInput(1, 2));
    expect(differentService.id).not.toBe(first.id);
    expect(["ASSIGNED", "PENDING_ALLOCATION"]).toContain(
      differentService.status,
    );
  });

  it("assigns mandatory providers for each service", async () => {
    const service1 = await createLeadRecord(leadInput(2, 1));
    expect(service1.providerIds).toContain(1);
    expect(
      service1.providerIds.filter((id) => [2, 3, 4].includes(id)),
    ).toHaveLength(2);

    const service2 = await createLeadRecord(leadInput(3, 2));
    expect(service2.providerIds).toContain(5);
    expect(
      service2.providerIds.filter((id) => [6, 7, 8].includes(id)),
    ).toHaveLength(2);

    const service3 = await createLeadRecord(leadInput(4, 3));
    expect(service3.providerIds).toEqual(expect.arrayContaining([1, 4]));
    expect(service3.providerIds).toHaveLength(3);
  });

  it("rotates pool providers fairly and persists rotation state", async () => {
    const poolCounts = new Map<number, number>();

    for (let seed = 10; seed < 16; seed += 1) {
      const lead = await createLeadRecord(leadInput(seed, 1));
      expect(lead.status).toBe("ASSIGNED");
      for (const providerId of lead.providerIds.filter((id) => id !== 1)) {
        poolCounts.set(providerId, (poolCounts.get(providerId) ?? 0) + 1);
      }
    }

    expect([...poolCounts.keys()].sort()).toEqual([2, 3, 4]);
    for (const count of poolCounts.values()) {
      expect(count).toBe(4);
    }

    const rotation = await prisma.rotationState.findUnique({
      where: { poolKey: "service:1:pool" },
    });
    expect(rotation).not.toBeNull();
    expect(rotation?.lastIndex).toBeGreaterThanOrEqual(0);
  });

  it("never exceeds quota or creates inconsistent leads with 20 parallel submissions", async () => {
    const settled = await Promise.allSettled(
      Array.from({ length: 20 }, (_, index) =>
        createLeadRecord(leadInput(100 + index, (index % 3) + 1)),
      ),
    );
    const failures = settled.flatMap((result) =>
      result.status === "rejected" ? [String(result.reason)] : [],
    );
    expect(failures).toEqual([]);
    const results = settled.flatMap((result) =>
      result.status === "fulfilled" ? [result.value] : [],
    );

    const monthKey = currentMonthKey();
    const quotas = await prisma.providerQuota.findMany({ where: { monthKey } });
    for (const quota of quotas) {
      expect(quota.used).toBeGreaterThanOrEqual(0);
      expect(quota.used).toBeLessThanOrEqual(quota.quotaLimit);
    }

    const leads = await prisma.lead.findMany({
      where: { customerName: { startsWith: "Test Customer" } },
      include: { assignments: true },
    });

    expect(leads).toHaveLength(20);
    for (const lead of leads) {
      if (lead.status === "ASSIGNED") {
        expect(lead.assignments).toHaveLength(3);
        expect(
          new Set(lead.assignments.map((assignment) => assignment.providerId))
            .size,
        ).toBe(3);
      } else {
        expect(lead.status).toBe("PENDING_ALLOCATION");
        expect(lead.assignments).toHaveLength(0);
        expect(lead.pendingReason).toBeTruthy();
      }
    }

    expect(
      results.filter((result) => result.status === "ASSIGNED").length,
    ).toBeGreaterThan(0);
  });

  it("marks leads pending without partial assignment when a mandatory provider is out of quota", async () => {
    const monthKey = currentMonthKey();
    await prisma.providerQuota.update({
      where: { providerId_monthKey: { providerId: 1, monthKey } },
      data: { used: 10 },
    });

    const lead = await createLeadRecord(leadInput(200, 1));
    expect(lead.status).toBe("PENDING_ALLOCATION");
    expect(lead.reason).toContain("Provider 1 quota exhausted");
    expect(lead.providerIds).toHaveLength(0);

    const assignments = await prisma.leadAssignment.count({
      where: { leadId: lead.id },
    });
    expect(assignments).toBe(0);
  });

  it("does not assign to inactive providers", async () => {
    await prisma.provider.update({
      where: { id: 2 },
      data: { isActive: false },
    });

    const lead = await createLeadRecord(leadInput(201, 1));
    expect(lead.status).toBe("ASSIGNED");
    expect(lead.providerIds).not.toContain(2);
    expect(lead.providerIds).toEqual(expect.arrayContaining([1, 3, 4]));

    await prisma.provider.update({
      where: { id: 1 },
      data: { isActive: false },
    });
    const pending = await createLeadRecord(leadInput(202, 1));
    expect(pending.status).toBe("PENDING_ALLOCATION");
    expect(pending.reason).toContain("Provider 1 is inactive");
  });

  it("retries pending allocations in arrival order without breaking all-or-nothing", async () => {
    const monthKey = currentMonthKey();
    await prisma.providerQuota.update({
      where: { providerId_monthKey: { providerId: 1, monthKey } },
      data: { used: 10 },
    });

    const first = await createLeadRecord(leadInput(210, 1));
    const second = await createLeadRecord(leadInput(211, 1));
    expect(first.status).toBe("PENDING_ALLOCATION");
    expect(second.status).toBe("PENDING_ALLOCATION");

    await prisma.providerQuota.update({
      where: { providerId_monthKey: { providerId: 1, monthKey } },
      data: { used: 0 },
    });

    const retry = await retryPendingAllocations();
    expect(retry.attempted).toBe(2);
    expect(retry.results.every((result) => result.status === "ASSIGNED")).toBe(
      true,
    );

    for (const result of retry.results) {
      const assignments = await prisma.leadAssignment.count({
        where: { leadId: result.leadId },
      });
      expect(assignments).toBe(3);
    }
  });

  it("retries failed notifications without creating duplicate assignments", async () => {
    await setForceNotificationFailure(true);
    const lead = await createLeadRecord(leadInput(220, 1));
    expect(lead.status).toBe("ASSIGNED");

    const failedBefore = await prisma.notification.findMany({
      where: { status: "FAILED" },
      include: { assignment: true },
    });
    expect(failedBefore).toHaveLength(3);
    expect(
      failedBefore.every((notification) => notification.attempts === 1),
    ).toBe(true);

    const assignmentCountBefore = await prisma.leadAssignment.count({
      where: { leadId: lead.id },
    });

    await setForceNotificationFailure(false);
    const retry = await retryFailedNotifications();
    expect(retry.sent).toBe(3);

    const assignmentCountAfter = await prisma.leadAssignment.count({
      where: { leadId: lead.id },
    });
    expect(assignmentCountAfter).toBe(assignmentCountBefore);

    const notifications = await prisma.notification.findMany({
      where: { assignment: { leadId: lead.id } },
    });
    expect(
      notifications.every((notification) => notification.status === "SENT"),
    ).toBe(true);
  });

  it("allocateLead returns already assigned for assigned leads", async () => {
    const lead = await createLeadRecord(leadInput(230, 1));
    const again = await allocateLead(lead.id);
    expect(again.status).toBe("ALREADY_ASSIGNED");
  });
});
