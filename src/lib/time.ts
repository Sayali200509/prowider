import { QUOTA_TIME_ZONE } from "@/lib/config";

export function monthKeyForDate(
  date: Date = new Date(),
  timeZone: string = QUOTA_TIME_ZONE,
): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(date);

  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;

  if (!year || !month) {
    throw new Error("Unable to determine month key");
  }

  return `${year}-${month}`;
}

export function currentMonthKey(): string {
  return monthKeyForDate(new Date());
}
