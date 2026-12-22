import { prisma } from "@/lib/db";

export async function GET() {
  const result = await prisma.leadAssignment.aggregate({ _max: { id: true } });
  return Response.json({ lastId: result._max.id ?? 0 });
}
