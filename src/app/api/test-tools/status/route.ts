import { prisma } from "@/lib/db";
import { MONTHLY_QUOTA_DEFAULT } from "@/lib/config";
import { isForceNotificationFailure } from "@/lib/notifications/service";
import { currentMonthKey } from "@/lib/time";

export async function GET() {
  const monthKey = currentMonthKey();

  const [
    providers,
    quotas,
    pendingAllocations,
    pendingNotifications,
    failedNotifications,
    forceFailure,
  ] = await Promise.all([
    prisma.provider.findMany({
      orderBy: { id: "asc" },
      include: {
        providerServices: {
          include: { service: { select: { id: true, name: true } } },
        },
      },
    }),
    prisma.providerQuota.findMany({ where: { monthKey } }),
    prisma.lead.count({ where: { status: "PENDING_ALLOCATION" } }),
    prisma.notification.count({ where: { status: "PENDING" } }),
    prisma.notification.count({ where: { status: "FAILED" } }),
    isForceNotificationFailure(),
  ]);

  const quotaByProvider = new Map(
    quotas.map((quota) => [quota.providerId, quota]),
  );

  const providerSummaries = await Promise.all(
    providers.map(async (provider) => {
      const quota = quotaByProvider.get(provider.id);
      const quotaLimit =
        quota?.quotaLimit ?? provider.monthlyQuota ?? MONTHLY_QUOTA_DEFAULT;
      const used = quota?.used ?? 0;
      const latestSubscription = await prisma.subscription.findFirst({
        where: { providerId: provider.id },
        orderBy: { createdAt: "desc" },
        include: {
          payment: {
            select: {
              id: true,
              gatewayPaymentId: true,
              amount: true,
              status: true,
              createdAt: true,
            },
          },
        },
      });

      return {
        id: provider.id,
        name: provider.name,
        isActive: provider.isActive,
        monthlyQuota: provider.monthlyQuota,
        services: provider.providerServices
          .map((mapping) => mapping.service.name)
          .sort((a, b) => a.localeCompare(b)),
        monthKey,
        quotaLimit,
        used,
        remainingQuota: Math.max(0, quotaLimit - used),
        latestSubscription: latestSubscription
          ? {
              id: latestSubscription.id,
              status: latestSubscription.status,
              createdAt: latestSubscription.createdAt,
              activatedAt: latestSubscription.activatedAt,
              payment: latestSubscription.payment,
            }
          : null,
      };
    }),
  );

  return Response.json({
    monthKey,
    forceNotificationFailure: forceFailure,
    counts: {
      pendingAllocations,
      pendingNotifications,
      failedNotifications,
    },
    providers: providerSummaries,
  });
}
