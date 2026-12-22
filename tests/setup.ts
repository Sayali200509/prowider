import "dotenv/config";

if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
} else {
  process.env.DATABASE_URL ??=
    "postgresql://postgres:postgres@localhost:5432/prowider_test";
}

process.env.WEBHOOK_SECRET ??= "test-webhook-secret";
process.env.TEST_TOOLS_PASSWORD ??= "test-tools-password";
process.env.TEST_TOOLS_SESSION_SECRET ??= "test-tools-session-secret";
process.env.NOTIFICATION_MODE ??= "console";
process.env.FORCE_NOTIFICATION_FAILURE ??= "false";
