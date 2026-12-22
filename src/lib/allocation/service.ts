import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import {
  ALLOCATION_RULES,
  MONTHLY_QUOTA_DEFAULT,
  poolKeyForService,
} from "@/lib/config";
import { processNotificationIds } from "@/lib/notifications/process";
import { currentMonthKey } from "@/lib/time";

export type LeadAllocationStatus =
  "ASSIGNED" | "PENDING_ALLOCATION" | "ALREADY_ASSIGNED";

export interface AllocateLeadResult {
  leadId: number;
  status: LeadAllocationStatus;
  reason: string | null;
  providerIds: number[];
  notificationIds: number[];
}

export interface PendingAllocationRetryResult {
  leadId: number;
  status: LeadAllocationStatus | "ERROR";
  reason: string | null;
  providerIds: number[];
  notificationIds: number[];
}

interface ProviderQuotaRow {
  providerId: number;
  monthKey: string;
  quotaLimit: number;
  used: number;
  isActive: boolean;
  name: string;
}

interface ProviderState {
  exists: boolean;
  isActive: boolean;
  used: number;
  quotaLimit: number;
  name: string;
}

function uniqueSorted(ids: number[]): number[] {
  return [...new Set(ids)].sort((a, b) => a - b);
}

async function ensureMonthlyQuotas(
  tx: Prisma.TransactionClient,
  providers: Array<{ id: number; monthlyQuota: number }>,
  monthKey: string,
): Promise<void> {
  for (const provider of [...providers].sort((a, b) => a.id - b.id)) {
    await tx.$executeRaw(Prisma.sql`
      INSERT INTO "ProviderQuota" ("providerId", "monthKey", "quotaLimit", "used")
      VALUES (${provider.id}, ${monthKey}, ${provider.monthlyQuota || MONTHLY_QUOTA_DEFAULT}, 0)
      ON CONFLICT ("providerId", "monthKey") DO NOTHING
    `);
  }
}

async function lockRotationState(
  tx: Prisma.TransactionClient,
  poolKey: string,
): Promise<number> {
  await tx.$executeRaw(Prisma.sql`
    INSERT INTO "RotationState" ("poolKey", "lastIndex", "updatedAt")
    VALUES (${poolKey}, -1, NOW())
    ON CONFLICT ("poolKey") DO NOTHING
  `);

  const rows = await tx.$queryRaw<Array<{ lastIndex: number }>>(Prisma.sql`
    SELECT "lastIndex"
    FROM "RotationState"
    WHERE "poolKey" = ${poolKey}
    FOR UPDATE
  `);

  return rows[0]?.lastIndex ?? -1;
}

async function lockProviderQuotas(
  tx: Prisma.TransactionClient,
  providerIds: number[],
  monthKey: string,
): Promise<ProviderQuotaRow[]> {
  if (providerIds.length === 0) {
    return [];
  }

  return tx.$queryRaw<ProviderQuotaRow[]>(Prisma.sql`
    SELECT
      pq."providerId",
      pq."monthKey",
      pq."quotaLimit",
      pq."used",
      p."isActive",
      p."name"
    FROM "ProviderQuota" pq
    JOIN "Provider" p ON p."id" = pq."providerId"
    WHERE pq."providerId" IN (${Prisma.join(providerIds)})
      AND pq."monthKey" = ${monthKey}
    ORDER BY pq."providerId" ASC
    FOR UPDATE OF pq
  `);
}

function buildProviderState(
  providerIds: number[],
  rows: ProviderQuotaRow[],
): Map<number, ProviderState> {
  const byProviderId = new Map(rows.map((row) => [row.providerId, row]));
  const state = new Map<number, ProviderState>();

  for (const providerId of providerIds) {
    const row = byProviderId.get(providerId);
    state.set(providerId, {
      exists: Boolean(row),
      isActive: row?.isActive ?? false,
      used: row?.used ?? 0,
      quotaLimit: row?.quotaLimit ?? 0,
      name: row?.name ?? `Provider ${providerId}`,
    });
  }

  return state;
}

function isEligible(state: ProviderState | undefined): boolean {
  return Boolean(
    state?.exists && state.isActive && state.used < state.quotaLimit,
  );
}

function mandatoryFailureReason(
  providerId: number,
  state: ProviderState | undefined,
): string | null {
  if (!state?.exists) {
    return `Provider ${providerId} is unavailable`;
  }
  if (!state.isActive) {
    return `Provider ${providerId} is inactive`;
  }
  if (state.used >= state.quotaLimit) {
    return `Provider ${providerId} quota exhausted`;
  }
  return null;
}

function selectPoolProviders(
  poolProviderIds: number[],
  pickCount: number,
  eligible: (providerId: number) => boolean,
  lastIndex: number,
): { providerIds: number[]; lastIndex: number } | null {
  const poolSize = poolProviderIds.length;
  if (pickCount <= 0 || poolSize === 0) {
    return pickCount === 0 ? { providerIds: [], lastIndex } : null;
  }

  const cursor =
    lastIndex < 0 ? -1 : ((lastIndex % poolSize) + poolSize) % poolSize;
  const selected: number[] = [];
  let nextLastIndex = cursor;

  for (
    let step = 0;
    step < poolSize && selected.length < pickCount;
    step += 1
  ) {
    const index = (cursor + 1 + step) % poolSize;
    const providerId = poolProviderIds[index];

    if (eligible(providerId)) {
      selected.push(providerId);
      nextLastIndex = index;
    }
  }

  if (selected.length !== pickCount) {
    return null;
  }

  return { providerIds: selected, lastIndex: nextLastIndex };
}

export async function allocateLead(
  leadId: number,
): Promise<AllocateLeadResult> {
  return prisma.$transaction(
    async (tx) => {
      const lead = await tx.lead.findUnique({
        where: { id: leadId },
        include: { service: { select: { id: true, name: true } } },
      });

      if (!lead) {
        throw new Error(`Lead ${leadId} not found`);
      }

      if (lead.status === "ASSIGNED") {
        return {
          leadId,
          status: "ALREADY_ASSIGNED",
          reason: null,
          providerIds: [],
          notificationIds: [],
        };
      }

      if (lead.status !== "RECEIVED" && lead.status !== "PENDING_ALLOCATION") {
        throw new Error(
          `Lead ${leadId} cannot be allocated from status ${lead.status}`,
        );
      }

      const rule = ALLOCATION_RULES[lead.serviceId];
      if (!rule) {
        throw new Error(`No allocation rule for service ${lead.serviceId}`);
      }

      const monthKey = currentMonthKey();
      const candidateProviderIds = uniqueSorted([
        ...rule.mandatoryProviderIds,
        ...rule.poolProviderIds,
      ]);
      const poolKey = poolKeyForService(lead.serviceId);

      const providers = await tx.provider.findMany({
        where: { id: { in: candidateProviderIds } },
        select: { id: true, monthlyQuota: true },
      });

      const lastIndex = await lockRotationState(tx, poolKey);
      await ensureMonthlyQuotas(tx, providers, monthKey);
      const quotaRows = await lockProviderQuotas(
        tx,
        candidateProviderIds,
        monthKey,
      );
      const providerState = buildProviderState(candidateProviderIds, quotaRows);

      let pendingReason: string | null = null;
      const mandatoryProviderIds: number[] = [];

      for (const providerId of rule.mandatoryProviderIds) {
        const reason = mandatoryFailureReason(
          providerId,
          providerState.get(providerId),
        );
        if (reason) {
          pendingReason = reason;
          break;
        }
        mandatoryProviderIds.push(providerId);
      }

      let poolSelection: { providerIds: number[]; lastIndex: number } | null =
        null;

      if (!pendingReason) {
        poolSelection = selectPoolProviders(
          rule.poolProviderIds,
          rule.poolPickCount,
          (providerId) => isEligible(providerState.get(providerId)),
          lastIndex,
        );

        if (!poolSelection) {
          pendingReason = `Service ${lead.serviceId} pool could not supply ${rule.poolPickCount} eligible provider(s)`;
        }
      }

      if (pendingReason || !poolSelection) {
        await tx.lead.update({
          where: { id: leadId },
          data: {
            status: "PENDING_ALLOCATION",
            pendingReason: pendingReason ?? "Allocation failed",
          },
        });

        return {
          leadId,
          status: "PENDING_ALLOCATION",
          reason: pendingReason ?? "Allocation failed",
          providerIds: [],
          notificationIds: [],
        };
      }

      const selectedProviderIds = [
        ...mandatoryProviderIds,
        ...poolSelection.providerIds,
      ];

      for (const providerId of uniqueSorted(selectedProviderIds)) {
        const updated = await tx.$executeRaw(Prisma.sql`
        UPDATE "ProviderQuota"
        SET "used" = "used" + 1
        WHERE "providerId" = ${providerId}
          AND "monthKey" = ${monthKey}
          AND "used" < "quotaLimit"
      `);

        if (updated !== 1) {
          throw new Error(`Quota update failed for provider ${providerId}`);
        }
      }

      const providerIds: number[] = [];
      const notificationIds: number[] = [];

      for (const providerId of selectedProviderIds) {
        const assignment = await tx.leadAssignment.create({
          data: { leadId, providerId },
        });
        const notification = await tx.notification.create({
          data: {
            assignmentId: assignment.id,
            channel: "email",
            status: "PENDING",
          },
        });
        providerIds.push(providerId);
        notificationIds.push(notification.id);
      }

      await tx.rotationState.upsert({
        where: { poolKey },
        update: { lastIndex: poolSelection.lastIndex },
        create: { poolKey, lastIndex: poolSelection.lastIndex },
      });

      await tx.lead.update({
        where: { id: leadId },
        data: { status: "ASSIGNED", pendingReason: null },
      });

      return {
        leadId,
        status: "ASSIGNED",
        reason: null,
        providerIds,
        notificationIds,
      };
    },
    { timeout: 60000, maxWait: 60000 },
  );
}

export async function retryPendingAllocations(
  limit = 50,
): Promise<{ attempted: number; results: PendingAllocationRetryResult[] }> {
  const pendingLeads = await prisma.lead.findMany({
    where: { status: { in: ["RECEIVED", "PENDING_ALLOCATION"] } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: limit,
    select: { id: true },
  });

  const results: PendingAllocationRetryResult[] = [];

  for (const lead of pendingLeads) {
    try {
      const result = await allocateLead(lead.id);
      if (result.status === "ASSIGNED" && result.notificationIds.length > 0) {
        await processNotificationIds(result.notificationIds);
      }
      results.push(result);
    } catch (error) {
      results.push({
        leadId: lead.id,
        status: "ERROR",
        reason: error instanceof Error ? error.message : String(error),
        providerIds: [],
        notificationIds: [],
      });
    }
  }

  return { attempted: pendingLeads.length, results };
}
