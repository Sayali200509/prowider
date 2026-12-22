import { z } from "zod";
import { setForceNotificationFailure } from "@/lib/notifications/service";

const schema = z.object({
  enabled: z.boolean(),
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

  await setForceNotificationFailure(parsed.data.enabled);
  return Response.json({ ok: true, enabled: parsed.data.enabled });
}
