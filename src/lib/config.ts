export const MONTHLY_QUOTA_DEFAULT = 10;
export const QUOTA_TIME_ZONE = "Asia/Kolkata";
export const SUBSCRIPTION_AMOUNT_PAISE = 49900;
export const WEBHOOK_TIMESTAMP_TOLERANCE_MS = 5 * 60 * 1000;
export const DASHBOARD_PAGE_SIZE = 10;
export const NOTIFICATION_MAX_ATTEMPTS = 3;

export const SERVICE_SEED = [
  { id: 1, name: "Service 1" },
  { id: 2, name: "Service 2" },
  { id: 3, name: "Service 3" },
] as const;

export const PROVIDER_SEED = [
  { id: 1, name: "Provider 1", email: "provider1@example.com" },
  { id: 2, name: "Provider 2", email: "provider2@example.com" },
  { id: 3, name: "Provider 3", email: "provider3@example.com" },
  { id: 4, name: "Provider 4", email: "provider4@example.com" },
  { id: 5, name: "Provider 5", email: "provider5@example.com" },
  { id: 6, name: "Provider 6", email: "provider6@example.com" },
  { id: 7, name: "Provider 7", email: "provider7@example.com" },
  { id: 8, name: "Provider 8", email: "provider8@example.com" },
] as const;

export const PROVIDER_SERVICE_SEED: Array<{
  providerId: number;
  serviceId: number;
}> = [
  { providerId: 1, serviceId: 1 },
  { providerId: 1, serviceId: 3 },
  { providerId: 2, serviceId: 1 },
  { providerId: 2, serviceId: 3 },
  { providerId: 3, serviceId: 1 },
  { providerId: 3, serviceId: 3 },
  { providerId: 4, serviceId: 1 },
  { providerId: 4, serviceId: 3 },
  { providerId: 5, serviceId: 2 },
  { providerId: 5, serviceId: 3 },
  { providerId: 6, serviceId: 2 },
  { providerId: 6, serviceId: 3 },
  { providerId: 7, serviceId: 2 },
  { providerId: 7, serviceId: 3 },
  { providerId: 8, serviceId: 2 },
  { providerId: 8, serviceId: 3 },
];

export const ALLOCATION_RULES: Record<
  number,
  {
    mandatoryProviderIds: number[];
    poolProviderIds: number[];
    poolPickCount: number;
  }
> = {
  1: {
    mandatoryProviderIds: [1],
    poolProviderIds: [2, 3, 4],
    poolPickCount: 2,
  },
  2: {
    mandatoryProviderIds: [5],
    poolProviderIds: [6, 7, 8],
    poolPickCount: 2,
  },
  3: {
    mandatoryProviderIds: [1, 4],
    poolProviderIds: [2, 3, 5, 6, 7, 8],
    poolPickCount: 1,
  },
};

export function poolKeyForService(serviceId: number): string {
  return `service:${serviceId}:pool`;
}
