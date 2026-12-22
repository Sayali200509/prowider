import { randomInt, randomUUID } from "node:crypto";
import { z } from "zod";
import { createLeadRecord, DuplicateLeadError } from "@/lib/leads";

const leadSchema = z.object({
  serviceId: z.coerce.number().int().min(1).max(3).optional(),
  customerName: z.string().trim().min(1).max(100).optional(),
  city: z.string().trim().min(1).max(100).optional(),
});

function randomMobile(): string {
  return String(randomInt(6_000_000_000, 9_999_999_999));
}

export async function POST(request: Request) {
  let input: z.infer<typeof leadSchema> = {};

  try {
    const body = await request.json();
    const parsed = leadSchema.safeParse(body);
    if (parsed.success) {
      input = parsed.data;
    }
  } catch {
    // Empty body is allowed for quick test-lead generation.
  }

  const suffix = randomUUID().slice(0, 8);
  const serviceId = input.serviceId ?? randomInt(1, 4);

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const mobile = randomMobile();

    try {
      const lead = await createLeadRecord({
        customerName: input.customerName ?? `Test Customer ${suffix}`,
        mobile,
        city: input.city ?? "Test City",
        serviceId,
        description: "Generated from test tools",
      });

      return Response.json({ ok: true, ...lead }, { status: 201 });
    } catch (error) {
      if (error instanceof DuplicateLeadError && attempt < 4) {
        continue;
      }
      if (error instanceof DuplicateLeadError) {
        return Response.json({ error: error.message }, { status: 409 });
      }
      throw error;
    }
  }

  return Response.json(
    { error: "Unable to generate a unique test lead" },
    { status: 500 },
  );
}
