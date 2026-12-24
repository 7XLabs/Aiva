// Central view of which integrations are configured. Used by the health
// endpoint, the doctor script and anything that builds public URLs.
import type { NextRequest } from "next/server";
import { dashboardAccess } from "./auth";
import { getBrain } from "./llm";

export const env = {
  hasTwilio: () =>
    Boolean(
      process.env.TWILIO_ACCOUNT_SID &&
        process.env.TWILIO_AUTH_TOKEN &&
        process.env.TWILIO_PHONE_NUMBER
    ),
  hasDatabase: () => Boolean(process.env.DATABASE_URL),
  // Asked for *and* running under server.ts, which owns the websocket.
  hasRealtimeVoice: () =>
    process.env.VOICE_MODE === "realtime" && process.env.AIVA_VOICE_SOCKET === "1",
};

// The address customers and Twilio reach us on. A forwarded host can be
// forged, but then a Twilio signature check simply fails.
export function appUrl(req?: NextRequest): string {
  const configured = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL;
  if (configured) return configured.replace(/\/+$/, "");
  if (!req) return "http://localhost:3000";
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? req.nextUrl.host;
  const proto = req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "");
  return `${proto}://${host}`;
}

export function brainStatus(): { provider: string; model: string; error?: string } {
  try {
    const { provider, model } = getBrain();
    return { provider, model };
  } catch (err) {
    return { provider: "none", model: "", error: err instanceof Error ? err.message : String(err) };
  }
}

// Human-readable startup summary — call from a script or the health route.
export function integrationSummary(): string[] {
  const brain = brainStatus();
  const access = dashboardAccess();
  return [
    brain.error
      ? `✗ AI model: ${brain.error}`
      : brain.provider === "demo"
        ? "○ AI model: scripted demo brain (set ANTHROPIC_API_KEY, or LLM_BASE_URL + LLM_MODEL)"
        : `✓ AI model: ${brain.model} via ${brain.provider}`,
    env.hasTwilio()
      ? `✓ Twilio: calls, SMS and WhatsApp${env.hasRealtimeVoice() ? " (realtime voice)" : ""}`
      : "○ Twilio not set: web chat works, calls and texts are off",
    env.hasDatabase()
      ? "✓ Storage: Postgres"
      : "○ Storage: JSON file (set DATABASE_URL for Postgres; required on serverless hosts)",
    access === "token"
      ? "✓ Dashboard: protected by DASHBOARD_TOKEN"
      : access === "open"
        ? "○ Dashboard: open to anyone who can reach this server"
        : "✗ Dashboard: locked until you set DASHBOARD_TOKEN",
  ];
}
