import { prisma } from "@/lib/db";
import {
  MONTHLY_QUOTA_DEFAULT,
  PROVIDER_SEED,
  PROVIDER_SERVICE_SEED,
  SERVICE_SEED,
} from "@/lib/config";
import { currentMonthKey } from "@/lib/time";

export async function resetDemoData(): Promise<{ monthKey: string }> {
  const monthKey = currentMonthKey();

  await prisma.$transaction(
    async (tx) => {
      await tx.paymentEvent.deleteMany();
      await tx.payment.deleteMany();
      await tx.subscription.deleteMany();
      await tx.notification.deleteMany();
      await tx.leadAssignment.deleteMany();
      await tx.lead.deleteMany();
      await tx.providerQuota.deleteMany();
      await tx.rotationState.deleteMany();
      await tx.appSetting.deleteMany();

      for (const service of SERVICE_SEED) {
        await tx.service.upsert({
          where: { id: service.id },
          update: { name: service.name },
          create: service,
        });
      }

      for (const provider of PROVIDER_SEED) {
        await tx.provider.upsert({
          where: { id: provider.id },
          update: {
            name: provider.name,
            email: provider.email,
            isActive: true,
            monthlyQuota: MONTHLY_QUOTA_DEFAULT,
          },
          create: {
            id: provider.id,
            name: provider.name,
            email: provider.email,
            isActive: true,
            monthlyQuota: MONTHLY_QUOTA_DEFAULT,
          },
        });
      }

      for (const mapping of PROVIDER_SERVICE_SEED) {
        await tx.providerService.upsert({
          where: {
            providerId_serviceId: {
              providerId: mapping.providerId,
              serviceId: mapping.serviceId,
            },
          },
          update: {},
          create: mapping,
        });
      }

      for (const provider of PROVIDER_SEED) {
        await tx.providerQuota.create({
          data: {
            providerId: provider.id,
            monthKey,
            quotaLimit: MONTHLY_QUOTA_DEFAULT,
            used: 0,
          },
        });
      }
    },
    { timeout: 120000, maxWait: 60000 },
  );

  return { monthKey };
}
