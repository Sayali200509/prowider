import { createLeadSchema } from "@/lib/validation/leads";
import { normalizeIndianMobile } from "@/lib/mobile";
import { createLeadRecord, DuplicateLeadError } from "@/lib/leads";

export async function POST(request: Request) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = createLeadSchema.safeParse(body);

  if (!parsed.success) {
    return Response.json(
      {
        error: "Invalid request",
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400 },
    );
  }

  const mobile = normalizeIndianMobile(parsed.data.mobile);

  if (!mobile) {
    return Response.json({ error: "Invalid mobile number" }, { status: 400 });
  }

  try {
    const lead = await createLeadRecord({ ...parsed.data, mobile });

    return Response.json(
      {
        id: lead.id,
        status: lead.status,
        reason: lead.reason,
        providerIds: lead.providerIds,
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof DuplicateLeadError) {
      return Response.json({ error: error.message }, { status: 409 });
    }
    throw error;
  }
}
