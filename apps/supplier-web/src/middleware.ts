import { NextRequest, NextResponse } from "next/server";

const SESSION_COOKIE_NAME = "dg_session";

const PROTECTED_PREFIXES = ["/store", "/admin", "/supplier", "/superadmin"];

export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

  if (!isProtected) {
    return NextResponse.next();
  }

  const sessionCookie = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!sessionCookie || !sessionCookie.includes(".")) {
    const loginUrl = new URL("/", request.url);
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/store/:path*",
    "/admin/:path*",
    "/supplier/:path*",
    "/superadmin/:path*",
  ],
};
