import { prisma } from "@/lib/db";

export async function GET() {
  const providers = await prisma.provider.findMany({
    orderBy: { id: "asc" },
    select: {
      id: true,
      name: true,
      isActive: true,
      providerServices: {
        select: {
          service: { select: { id: true, name: true } },
        },
      },
    },
  });

  return Response.json({
    providers: providers.map((provider) => ({
      id: provider.id,
      name: provider.name,
      isActive: provider.isActive,
      services: provider.providerServices
        .map((mapping) => mapping.service.name)
        .sort((a, b) => a.localeCompare(b)),
    })),
  });
}
