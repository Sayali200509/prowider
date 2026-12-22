import { createHmac, timingSafeEqual } from "node:crypto";
import { ADMIN_SESSION_MAX_AGE_SECONDS } from "@/lib/test-tools/constants";

function sessionSecret(): string {
  const secret = process.env.TEST_TOOLS_SESSION_SECRET;
  if (!secret) {
    throw new Error("TEST_TOOLS_SESSION_SECRET is not configured");
  }
  return secret;
}

export function createAdminSessionValue(): string {
  const expiresAt = Date.now() + ADMIN_SESSION_MAX_AGE_SECONDS * 1000;
  const signature = createHmac("sha256", sessionSecret())
    .update(String(expiresAt), "utf8")
    .digest("hex");
  return `${expiresAt}.${signature}`;
}

export function verifyAdminSessionValue(value: string | undefined): boolean {
  if (!value) return false;

  const [expiresAtRaw, signature] = value.split(".");
  if (!expiresAtRaw || !signature) return false;

  const expiresAt = Number(expiresAtRaw);
  if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) return false;

  const expected = createHmac("sha256", sessionSecret())
    .update(expiresAtRaw, "utf8")
    .digest("hex");
  const expectedBuffer = Buffer.from(expected, "utf8");
  const actualBuffer = Buffer.from(signature, "utf8");

  return (
    expectedBuffer.length === actualBuffer.length &&
    timingSafeEqual(expectedBuffer, actualBuffer)
  );
}
