import { resetDemoData } from "@/lib/test-tools/reset";

export const RUN_DB_TESTS = Boolean(process.env.TEST_DATABASE_URL);

export async function resetTestDatabase() {
  return resetDemoData();
}

export function uniqueMobile(seed: number): string {
  const suffix = String(seed).padStart(8, "0");
  return `98${suffix.slice(-8)}`;
}
