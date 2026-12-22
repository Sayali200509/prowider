import { z } from "zod";
import { prisma } from "@/lib/db";

const schema = z.object({
  providerId: z.coerce.number().int().positive(),
  isActive: z.boolean(),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid request", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const provider = await prisma.provider.update({
    where: { id: parsed.data.providerId },
    data: { isActive: parsed.data.isActive },
    select: { id: true, name: true, isActive: true },
  });

  return Response.json({ ok: true, provider });
}
