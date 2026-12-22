import { prisma } from "@/lib/db";
import {
  isForceNotificationFailure,
  sendNotification,
} from "@/lib/notifications/service";

export interface NotificationProcessResult {
  processed: number;
  sent: number;
  failed: number;
}

function buildMessage(notification: {
  assignment: {
    provider: { name: string; email: string };
    lead: {
      customerName: string;
      mobile: string;
      city: string;
      description: string | null;
      service: { name: string };
    };
  };
}): { to: string; subject: string; text: string } {
  const { provider, lead } = notification.assignment;
  const overrideTo = process.env.NOTIFICATION_OVERRIDE_TO?.trim();
  const to = overrideTo || provider.email;
  const subject = `New ${lead.service.name} lead for ${provider.name}`;
  const text = [
    `Customer: ${lead.customerName}`,
    `Mobile: ${lead.mobile}`,
    `City: ${lead.city}`,
    `Service: ${lead.service.name}`,
    `Description: ${lead.description ?? ""}`,
  ].join("\n");

  return { to, subject, text };
}

export async function processNotificationIds(
  notificationIds: number[],
): Promise<NotificationProcessResult> {
  if (notificationIds.length === 0) {
    return { processed: 0, sent: 0, failed: 0 };
  }

  const notifications = await prisma.notification.findMany({
    where: {
      id: { in: notificationIds },
      status: { in: ["PENDING", "FAILED"] },
    },
    include: {
      assignment: {
        include: {
          provider: { select: { name: true, email: true } },
          lead: {
            include: {
              service: { select: { name: true } },
            },
          },
        },
      },
    },
    orderBy: { id: "asc" },
  });

  const forced = await isForceNotificationFailure();
  const now = new Date();
  let sent = 0;
  let failed = 0;

  for (const notification of notifications) {
    const attempts = notification.attempts + 1;

    if (forced) {
      await prisma.notification.update({
        where: { id: notification.id },
        data: {
          status: "FAILED",
          attempts,
          lastError: "Forced notification failure",
          lastAttemptAt: now,
        },
      });
      failed += 1;
      continue;
    }

    try {
      await sendNotification(buildMessage(notification));
      await prisma.notification.update({
        where: { id: notification.id },
        data: {
          status: "SENT",
          attempts,
          lastError: null,
          lastAttemptAt: now,
        },
      });
      sent += 1;
    } catch (error) {
      await prisma.notification.update({
        where: { id: notification.id },
        data: {
          status: "FAILED",
          attempts,
          lastError: error instanceof Error ? error.message : String(error),
          lastAttemptAt: now,
        },
      });
      failed += 1;
    }
  }

  return { processed: notifications.length, sent, failed };
}

export async function retryFailedNotifications(
  limit = 100,
): Promise<NotificationProcessResult> {
  const failed = await prisma.notification.findMany({
    where: { status: { in: ["FAILED", "PENDING"] } },
    orderBy: { id: "asc" },
    take: limit,
    select: { id: true },
  });

  return processNotificationIds(failed.map((notification) => notification.id));
}
