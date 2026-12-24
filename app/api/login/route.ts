import { NextRequest, NextResponse } from "next/server";
import { safeEqual, SESSION_COOKIE, sessionValue } from "@/lib/auth";
import { clientKey, rateLimit } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!rateLimit(clientKey(req, "login"), 10, 600_000).ok) {
    return NextResponse.json({ error: "Too many attempts. Try again in a few minutes." }, { status: 429 });
  }
  const { token } = (await req.json().catch(() => ({}))) as { token?: unknown };
  const expected = process.env.DASHBOARD_TOKEN;
  if (!expected || typeof token !== "string" || !safeEqual(token.trim(), expected)) {
    return NextResponse.json({ error: "That token isn't right." }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, sessionValue(expected), {
    httpOnly: true,
    sameSite: "lax",
    secure: req.nextUrl.protocol === "https:" || req.headers.get("x-forwarded-proto") === "https",
    maxAge: 60 * 60 * 24 * 30,
    path: "/",
  });
  return res;
}
