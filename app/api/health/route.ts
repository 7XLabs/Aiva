import { NextResponse } from "next/server";
import { dashboardAccess } from "@/lib/auth";
import { brainStatus, env, integrationSummary } from "@/lib/env";
import { store } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Uptime probe: is the database reachable, and what is configured?
export async function GET() {
  const storage = await store()
    .list("business")
    .then(() => true)
    .catch((err) => {
      console.error("health: storage unreachable", err);
      return false;
    });
  const brain = brainStatus();
  return NextResponse.json(
    {
      status: storage ? "ok" : "degraded",
      time: new Date().toISOString(),
      integrations: {
        ai: brain.error ? false : brain.provider,
        anthropic: brain.provider === "anthropic",
        twilio: env.hasTwilio(),
        realtimeVoice: env.hasRealtimeVoice(),
        postgres: env.hasDatabase(),
        storage,
        dashboardAuth: dashboardAccess() === "token",
      },
      notes: integrationSummary(),
    },
    { status: storage ? 200 : 503 }
  );
}
