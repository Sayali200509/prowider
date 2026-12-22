import { execSync } from "node:child_process";

export default async function globalSetup() {
  const databaseUrl = process.env.TEST_DATABASE_URL;

  if (!databaseUrl) {
    console.warn(
      "TEST_DATABASE_URL is not set; database integration tests will be skipped.",
    );
    return;
  }

  const command =
    process.platform === "win32"
      ? "npx.cmd prisma migrate deploy"
      : "npx prisma migrate deploy";

  execSync(command, {
    env: { ...process.env, DATABASE_URL: databaseUrl, DIRECT_URL: databaseUrl },
    stdio: "inherit",
  });
}
