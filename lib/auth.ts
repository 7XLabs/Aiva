// Who may see customer data. One token protects the dashboard, onboarding and
// every API route that isn't explicitly public.
import { createHash, createHmac, timingSafeEqual } from "crypto";

export const SESSION_COOKIE = "aiva_session";

const digest = (s: string) => createHash("sha256").update(s).digest();

export function safeEqual(a: string | null | undefined, b: string | null | undefined): boolean {
  return Boolean(a && b) && timingSafeEqual(digest(a!), digest(b!));
}

// "open"   – local development, or explicitly opted in
// "token"  – DASHBOARD_TOKEN is set
// "locked" – production without a token: refuse rather than leak names,
//            phone numbers and transcripts to whoever finds the URL
export function dashboardAccess(): "open" | "token" | "locked" {
  if (process.env.DASHBOARD_TOKEN) return "token";
  const optedIn = process.env.AIVA_OPEN_DASHBOARD === "true";
  return optedIn || process.env.NODE_ENV !== "production" ? "open" : "locked";
}

// The cookie never contains the token itself.
export const sessionValue = (token: string) =>
  createHmac("sha256", token).update("aiva-session").digest("hex");

interface AuthRequest {
  headers: Headers;
  cookies: { get(name: string): { value: string } | undefined };
}

export function isAuthorized(req: AuthRequest): boolean {
  const access = dashboardAccess();
  if (access !== "token") return access === "open";
  const token = process.env.DASHBOARD_TOKEN!;
  const header =
    req.headers.get("x-aiva-token") ??
    /^Bearer (.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  return (
    safeEqual(header, token) ||
    safeEqual(req.cookies.get(SESSION_COOKIE)?.value, sessionValue(token))
  );
}

// Signs values that travel through someone else's hands: calendar links,
// realtime voice sessions.
export function sign(purpose: string, value: string): string | undefined {
  const secret = process.env.DASHBOARD_TOKEN || process.env.TWILIO_AUTH_TOKEN;
  if (!secret) return undefined;
  return createHmac("sha256", secret).update(`${purpose}:${value}`).digest("base64url");
}

export const isSigned = (purpose: string, value: string, signature: string | null | undefined) =>
  safeEqual(signature, sign(purpose, value));
