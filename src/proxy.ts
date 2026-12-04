import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { verifyToken, AUTH_COOKIE } from "@/lib/auth";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get(AUTH_COOKIE)?.value;
  const user = token ? await verifyToken(token) : null;

  if (pathname.startsWith("/dashboard") && !user) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  if (pathname === "/login" && user) {
    // Honour `?next=` so admins landing on /login?next=/admin don't get
    // bounced to /dashboard. Only accept same-origin relative paths to
    // prevent open-redirect via the login URL.
    const rawNext = request.nextUrl.searchParams.get("next");
    const safeNext =
      rawNext && rawNext.startsWith("/") && !rawNext.startsWith("//")
        ? rawNext
        : "/dashboard";
    const url = request.nextUrl.clone();
    url.search = "";
    url.pathname = safeNext.split("?")[0];
    const qIdx = safeNext.indexOf("?");
    if (qIdx >= 0) url.search = safeNext.slice(qIdx);
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*", "/login"],
};
