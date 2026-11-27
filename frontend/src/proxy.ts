import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE_NAME = "cp_session";

/**
 * Optimistic route protection: if there is no session cookie at all, send the visitor to
 * /login before the page even loads.
 *
 * This is only a UX shortcut. It cannot tell a valid session from an expired one; the
 * backend checks that on every API call, and AppShell redirects if /auth/me returns 401.
 */
export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const isLegacy = /^\/(dashboard|report|complaints|settings)(\/|$)/.test(path);
  if ((isLegacy || path === "/department") && process.env.CIVIC_LEGACY_UI !== "1") {
    return NextResponse.redirect(new URL("/campus", request.url));
  }
  if (request.cookies.has(SESSION_COOKIE_NAME)) return NextResponse.next();

  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("next", path + request.nextUrl.search);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  // Only the authenticated app pages. API calls (/api/v1/...) are never touched here.
  matcher: ["/campus/:path*", "/student/:path*", "/admin/:path*", "/studio/:path*", "/department", "/department/workspace/:path*", "/dashboard/:path*", "/report/:path*", "/complaints/:path*", "/settings/:path*"],
};
