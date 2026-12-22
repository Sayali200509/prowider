import { PrismaClient } from "@prisma/client";
import {
  MONTHLY_QUOTA_DEFAULT,
  PROVIDER_SEED,
  PROVIDER_SERVICE_SEED,
  SERVICE_SEED,
} from "../src/lib/config";
import { currentMonthKey } from "../src/lib/time";

const prisma = new PrismaClient();

async function main() {
  for (const service of SERVICE_SEED) {
    await prisma.service.upsert({
      where: { id: service.id },
      update: { name: service.name },
      create: service,
    });
  }

  for (const provider of PROVIDER_SEED) {
    await prisma.provider.upsert({
      where: { id: provider.id },
      update: { name: provider.name, email: provider.email },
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
    await prisma.providerService.upsert({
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

  const monthKey = currentMonthKey();

  for (const provider of PROVIDER_SEED) {
    await prisma.providerQuota.upsert({
      where: {
        providerId_monthKey: {
          providerId: provider.id,
          monthKey,
        },
      },
      update: {},
      create: {
        providerId: provider.id,
        monthKey,
        quotaLimit: MONTHLY_QUOTA_DEFAULT,
        used: 0,
      },
    });
  }

  console.log(
    `Seeded services, providers, service mappings, and ${monthKey} quotas.`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
