import { randomInt, randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { currentMonthKey } from "../src/lib/time";

const BASE_URL = process.env.CONCURRENCY_BASE_URL ?? "http://localhost:3000";
const BATCH_SIZE = 20;
const prisma = new PrismaClient();

interface LeadPayload {
  customerName: string;
  mobile: string;
  city: string;
  serviceId: number;
  description: string;
}

function randomMobile(): string {
  return String(randomInt(6_000_000_000, 9_999_999_999));
}

async function postLead(
  payload: LeadPayload,
): Promise<{ status: number; body: unknown }> {
  const response = await fetch(`${BASE_URL}/api/leads`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return {
    status: response.status,
    body: await response.json().catch(() => ({})),
  };
}

async function main() {
  const health = await fetch(`${BASE_URL}/api/health`).catch(() => null);
  if (!health || !health.ok) {
    console.error(
      `App is not reachable at ${BASE_URL}. Start it with npm run dev or npm run start.`,
    );
    process.exitCode = 1;
    return;
  }

  const batchId = randomUUID().slice(0, 8);
  const namePrefix = `Concurrency ${batchId}`;
  const payloads: LeadPayload[] = Array.from(
    { length: BATCH_SIZE },
    (_, index) => ({
      customerName: `${namePrefix} ${index + 1}`,
      mobile: randomMobile(),
      city: "Concurrency City",
      serviceId: (index % 3) + 1,
      description: "Concurrency test lead",
    }),
  );

  const responses = await Promise.all(
    payloads.map((payload) => postLead(payload)),
  );
  const created = responses.filter(
    (response) => response.status === 201,
  ).length;
  const rejected = responses.filter(
    (response) => response.status === 409,
  ).length;
  const errors = responses.filter(
    (response) => response.status !== 201 && response.status !== 409,
  ).length;

  const duplicateResponse = await postLead(payloads[0]);
  const duplicateRejected = duplicateResponse.status === 409;

  const leads = await prisma.lead.findMany({
    where: { customerName: { startsWith: namePrefix } },
    include: { assignments: true },
    orderBy: { id: "asc" },
  });

  const violations: string[] = [];

  if (leads.length !== BATCH_SIZE) {
    violations.push(
      `Expected ${BATCH_SIZE} leads in database, found ${leads.length}`,
    );
  }

  const mobileServiceCounts = new Map<string, number>();
  for (const lead of leads) {
    const key = `${lead.mobile}:${lead.serviceId}`;
    mobileServiceCounts.set(key, (mobileServiceCounts.get(key) ?? 0) + 1);
  }
  for (const [key, count] of mobileServiceCounts) {
    if (count > 1) violations.push(`Duplicate lead for ${key}`);
  }

  for (const lead of leads) {
    const providerIds = lead.assignments.map(
      (assignment) => assignment.providerId,
    );
    const uniqueProviderIds = new Set(providerIds);

    if (lead.status === "RECEIVED") {
      violations.push(`Lead ${lead.id} is still RECEIVED`);
    }

    if (lead.status === "ASSIGNED") {
      if (lead.assignments.length !== 3) {
        violations.push(
          `Lead ${lead.id} has ${lead.assignments.length} assignments, expected 3`,
        );
      }
      if (uniqueProviderIds.size !== lead.assignments.length) {
        violations.push(`Lead ${lead.id} has duplicate provider assignments`);
      }
    }

    if (lead.status === "PENDING_ALLOCATION") {
      if (lead.assignments.length !== 0) {
        violations.push(`Pending lead ${lead.id} has partial assignments`);
      }
      if (!lead.pendingReason) {
        violations.push(`Pending lead ${lead.id} is missing a reason`);
      }
    }
  }

  const assignmentPairs = await prisma.$queryRaw<
    Array<{ leadId: number; providerId: number; count: bigint }>
  >`
    SELECT "leadId", "providerId", COUNT(*)::bigint AS count
    FROM "LeadAssignment"
    GROUP BY "leadId", "providerId"
    HAVING COUNT(*) > 1
  `;
  if (assignmentPairs.length > 0) {
    violations.push(
      `${assignmentPairs.length} duplicate lead/provider assignment pairs found`,
    );
  }

  const monthKey = currentMonthKey();
  const quotaViolations = await prisma.$queryRaw<
    Array<{
      providerId: number;
      monthKey: string;
      used: number;
      quotaLimit: number;
    }>
  >`
    SELECT "providerId", "monthKey", "used", "quotaLimit"
    FROM "ProviderQuota"
    WHERE "monthKey" = ${monthKey}
      AND ("used" < 0 OR "used" > "quotaLimit")
  `;
  if (quotaViolations.length > 0) {
    violations.push(
      `${quotaViolations.length} quota rows violate used <= quotaLimit`,
    );
  }

  const assigned = leads.filter((lead) => lead.status === "ASSIGNED").length;
  const pending = leads.filter(
    (lead) => lead.status === "PENDING_ALLOCATION",
  ).length;

  console.log("Prowider concurrency report");
  console.log(`Base URL: ${BASE_URL}`);
  console.log(`Batch: ${batchId}`);
  console.log(
    `Responses: created=${created}, rejected=${rejected}, errors=${errors}`,
  );
  console.log(
    `Duplicate submission rejected: ${duplicateRejected ? "yes" : "no"}`,
  );
  console.log(
    `Database: leads=${leads.length}, assigned=${assigned}, pending=${pending}`,
  );
  console.log(`Violations: ${violations.length}`);
  for (const violation of violations) {
    console.log(`- ${violation}`);
  }

  if (!duplicateRejected) {
    violations.push(
      "Duplicate mobile+service submission was not rejected with 409",
    );
  }

  if (violations.length > 0 || errors > 0 || !duplicateRejected) {
    process.exitCode = 1;
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
