import { prisma } from "@/lib/db";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const afterId = Number(url.searchParams.get("afterId") ?? "0");
  const safeAfterId = Number.isInteger(afterId) && afterId >= 0 ? afterId : 0;

  const assignments = await prisma.leadAssignment.findMany({
    where: { id: { gt: safeAfterId } },
    orderBy: { id: "asc" },
    take: 100,
    include: {
      provider: { select: { id: true, name: true } },
      lead: { include: { service: { select: { id: true, name: true } } } },
    },
  });

  return Response.json({
    assignments: assignments.map((assignment) => ({
      assignmentId: assignment.id,
      leadId: assignment.lead.id,
      providerId: assignment.provider.id,
      providerName: assignment.provider.name,
      customerName: assignment.lead.customerName,
      mobile: assignment.lead.mobile,
      city: assignment.lead.city,
      serviceId: assignment.lead.service.id,
      serviceName: assignment.lead.service.name,
      assignedAt: assignment.assignedAt,
    })),
  });
}
