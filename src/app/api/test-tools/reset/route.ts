import { resetDemoData } from "@/lib/test-tools/reset";

export async function POST() {
  const result = await resetDemoData();
  return Response.json({ ok: true, ...result });
}
