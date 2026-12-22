import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_COOKIE_NAME } from "@/lib/test-tools/constants";
import { verifyAdminSessionValue } from "@/lib/test-tools/session";

const PROTECTED_PREFIXES = ["/test-tools", "/api/test-tools"];
const LOGIN_PATHS = new Set(["/test-tools/login", "/api/test-tools/login"]);

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (LOGIN_PATHS.has(pathname)) {
    return NextResponse.next();
  }

  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

  if (!isProtected) {
    return NextResponse.next();
  }

  const cookie = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
  let authenticated = false;

  try {
    authenticated = verifyAdminSessionValue(cookie);
  } catch {
    authenticated = false;
  }

  if (authenticated) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const loginUrl = new URL("/test-tools/login", request.url);
  loginUrl.searchParams.set("next", pathname);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/test-tools/:path*", "/api/test-tools/:path*"],
};
