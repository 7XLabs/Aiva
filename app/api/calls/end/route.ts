import { NextRequest, NextResponse } from "next/server";
import { endConversation } from "@/lib/conversation";
import { getCall } from "@/lib/db";
import { clientKey, rateLimit } from "@/lib/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Hangs up a web conversation and returns its post-call analysis. Phone calls
// end through Twilio's status callback instead.
export async function POST(req: NextRequest) {
  if (!rateLimit(clientKey(req, "end"), 20, 60_000).ok) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }
  const { callId } = (await req.json().catch(() => ({}))) as { callId?: string };
  const existing =
    typeof callId === "string" && callId.startsWith("web_") ? await getCall(callId) : undefined;
  if (!existing) return NextResponse.json({ error: "Call not found" }, { status: 404 });

  const call = (await endConversation(existing.id)) ?? existing;
  return NextResponse.json({
    id: call.id,
    outcome: call.outcome,
    summary: call.summary,
    sentiment: call.sentiment,
    intent: call.intent,
    resolved: call.resolved,
    actionItems: call.actionItems ?? [],
    upsellOpportunity: call.upsellOpportunity,
  });
}
