import { z } from "zod";
import {
  ADMIN_COOKIE_NAME,
  ADMIN_SESSION_MAX_AGE_SECONDS,
} from "@/lib/test-tools/constants";
import { createAdminSessionValue } from "@/lib/test-tools/session";

const loginSchema = z.object({
  password: z.string().min(1),
});

export async function POST(request: Request) {
  const expectedPassword = process.env.TEST_TOOLS_PASSWORD;
  if (!expectedPassword) {
    return Response.json(
      { error: "Test tools password is not configured" },
      { status: 500 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }

  if (parsed.data.password !== expectedPassword) {
    return Response.json({ error: "Invalid password" }, { status: 401 });
  }

  const value = createAdminSessionValue();
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  const cookie = `${ADMIN_COOKIE_NAME}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${ADMIN_SESSION_MAX_AGE_SECONDS}${secure}`;

  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Set-Cookie": cookie,
    },
  });
}
