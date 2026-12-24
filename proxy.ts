import { NextRequest, NextResponse } from "next/server";
import { dashboardAccess, isAuthorized, safeEqual, SESSION_COOKIE, sessionValue } from "./lib/auth";

// Everything matched below is private unless it is listed here. These routes
// are either harmless or check their own credentials (Twilio signatures,
// signed links, CRON_SECRET).
const PUBLIC_API = [
  "/api/health",
  "/api/login",
  "/api/chat",
  "/api/public",
  "/api/calls/end",
  "/api/voice",
  "/api/sms",
  "/api/calendar",
  "/api/reminders/run",
];

const isPublic = (path: string) =>
  PUBLIC_API.some((p) => path === p || path.startsWith(`${p}/`));

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname.startsWith("/embed/")) {
    // Which websites may show the chat widget. Default: any.
    const origins = process.env.EMBED_ALLOWED_ORIGINS?.split(/[\s,]+/).filter(Boolean).join(" ");
    const res = NextResponse.next();
    res.headers.set("Content-Security-Policy", `frame-ancestors ${origins ? `'self' ${origins}` : "*"}`);
    return res;
  }
  if (isPublic(pathname)) return NextResponse.next();

  // Another website must not be able to act on the owner's behalf.
  if (req.method !== "GET" && req.headers.get("sec-fetch-site") === "cross-site") {
    return NextResponse.json({ error: "cross-site request refused" }, { status: 403 });
  }
  if (isAuthorized(req)) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    const error =
      dashboardAccess() === "locked"
        ? "Set DASHBOARD_TOKEN to use this API in production."
        : "unauthorized";
    return NextResponse.json({ error }, { status: 401 });
  }

  // Bookmarkable sign-in link: /dashboard?token=…
  const token = process.env.DASHBOARD_TOKEN;
  if (token && safeEqual(req.nextUrl.searchParams.get("token"), token)) {
    const url = req.nextUrl.clone();
    url.searchParams.delete("token");
    const res = NextResponse.redirect(url);
    res.cookies.set(SESSION_COOKIE, sessionValue(token), {
      httpOnly: true,
      sameSite: "lax",
      secure: url.protocol === "https:",
      maxAge: 60 * 60 * 24 * 30,
    });
    return res;
  }

  const login = req.nextUrl.clone();
  login.pathname = "/login";
  login.search = `?next=${encodeURIComponent(pathname)}`;
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/dashboard/:path*", "/onboard/:path*", "/embed/:path*", "/api/:path*"],
};
