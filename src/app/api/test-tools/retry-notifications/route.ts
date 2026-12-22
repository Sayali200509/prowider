import { retryFailedNotifications } from "@/lib/notifications/process";

export async function POST() {
  const result = await retryFailedNotifications();
  return Response.json({ ok: true, ...result });
}
