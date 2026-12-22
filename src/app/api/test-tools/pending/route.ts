import { prisma } from "@/lib/db";

export async function GET() {
  const leads = await prisma.lead.findMany({
    where: { status: "PENDING_ALLOCATION" },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: 100,
    include: { service: { select: { id: true, name: true } } },
  });

  return Response.json({
    leads: leads.map((lead) => ({
      id: lead.id,
      customerName: lead.customerName,
      mobile: lead.mobile,
      city: lead.city,
      serviceId: lead.service.id,
      serviceName: lead.service.name,
      pendingReason: lead.pendingReason,
      createdAt: lead.createdAt,
    })),
  });
}
