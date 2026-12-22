import { z } from "zod";
import {
  createSubscription,
  ProviderNotFoundError,
} from "@/lib/payments/service";

const subscribeSchema = z.object({
  providerId: z.coerce.number().int().positive(),
});

export async function POST(request: Request) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = subscribeSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid request", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  try {
    const subscription = await createSubscription(parsed.data.providerId);
    return Response.json(subscription, { status: 201 });
  } catch (error) {
    if (error instanceof ProviderNotFoundError) {
      return Response.json({ error: error.message }, { status: 404 });
    }
    throw error;
  }
}
