import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { DASHBOARD_PAGE_SIZE, MONTHLY_QUOTA_DEFAULT } from "@/lib/config";
import { currentMonthKey } from "@/lib/time";

function parsePositiveInt(value: string | null, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const providerId = Number(id);

  if (!Number.isInteger(providerId) || providerId <= 0) {
    return Response.json({ error: "Invalid provider id" }, { status: 400 });
  }

  const provider = await prisma.provider.findUnique({
    where: { id: providerId },
    include: {
      providerServices: {
        include: { service: { select: { id: true, name: true } } },
      },
    },
  });

  if (!provider) {
    return Response.json({ error: "Provider not found" }, { status: 404 });
  }

  const url = new URL(request.url);
  const q = url.searchParams.get("q")?.trim() ?? "";
  const serviceId = parsePositiveInt(url.searchParams.get("serviceId"), 0);
  const requestedPage = parsePositiveInt(url.searchParams.get("page"), 1);
  const pageSize = DASHBOARD_PAGE_SIZE;
  const monthKey = currentMonthKey();

  const leadFilter: Prisma.LeadWhereInput = {};

  if (serviceId > 0) {
    leadFilter.serviceId = serviceId;
  }

  if (q) {
    leadFilter.OR = [
      { customerName: { contains: q, mode: "insensitive" } },
      { mobile: { contains: q, mode: "insensitive" } },
      { city: { contains: q, mode: "insensitive" } },
    ];
  }

  const assignmentWhere: Prisma.LeadAssignmentWhereInput = { providerId };
  if (Object.keys(leadFilter).length > 0) {
    assignmentWhere.lead = leadFilter;
  }

  const [total, totalAssignments, quota] = await Promise.all([
    prisma.leadAssignment.count({ where: assignmentWhere }),
    prisma.leadAssignment.count({ where: { providerId } }),
    prisma.providerQuota.findUnique({
      where: { providerId_monthKey: { providerId, monthKey } },
      select: { quotaLimit: true, used: true },
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(requestedPage, totalPages);
  const skip = (page - 1) * pageSize;

  const assignments = await prisma.leadAssignment.findMany({
    where: assignmentWhere,
    orderBy: { assignedAt: "desc" },
    skip,
    take: pageSize,
    include: {
      lead: {
        include: { service: { select: { id: true, name: true } } },
      },
    },
  });

  const quotaLimit =
    quota?.quotaLimit ?? provider.monthlyQuota ?? MONTHLY_QUOTA_DEFAULT;
  const used = quota?.used ?? 0;

  return Response.json({
    provider: {
      id: provider.id,
      name: provider.name,
      email: provider.email,
      isActive: provider.isActive,
      services: provider.providerServices
        .map((mapping) => mapping.service.name)
        .sort((a, b) => a.localeCompare(b)),
      monthKey,
      quotaLimit,
      used,
      remainingQuota: Math.max(0, quotaLimit - used),
      totalLeadsReceived: totalAssignments,
    },
    leads: {
      items: assignments.map((assignment) => ({
        assignmentId: assignment.id,
        leadId: assignment.lead.id,
        customerName: assignment.lead.customerName,
        mobile: assignment.lead.mobile,
        city: assignment.lead.city,
        serviceId: assignment.lead.service.id,
        serviceName: assignment.lead.service.name,
        description: assignment.lead.description,
        receivedAt: assignment.lead.createdAt,
        assignedAt: assignment.assignedAt,
      })),
      total,
      page,
      pageSize,
      totalPages,
    },
  });
}
