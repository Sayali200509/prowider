import { retryPendingAllocations } from "@/lib/allocation/service";

export async function POST() {
  const result = await retryPendingAllocations();
  return Response.json({ ok: true, ...result });
}
