import { NextRequest, NextResponse } from "next/server";
import { runAgentTurn, type ChatTurn } from "@/lib/agent";
import { openConversation, takeTurn } from "@/lib/conversation";
import { getBusiness } from "@/lib/db";
import { getLanguage } from "@/lib/languages";
import { clientKey, rateLimit, rateLimitHeaders } from "@/lib/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_MESSAGE = 1000;
const MAX_TURNS = 40;

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

// Powers the browser demo and the embeddable chat widget.
export async function POST(req: NextRequest) {
  // 30 messages/min per IP keeps the demo open without inviting abuse.
  const rl = rateLimit(clientKey(req, "chat"), 30, 60_000);
  if (!rl.ok) {
    return NextResponse.json(
      { reply: "You're sending messages very fast — give me a few seconds.", events: [] },
      { status: 429, headers: rateLimitHeaders(30, rl) }
    );
  }

  const body = await req.json().catch(() => null);
  const { businessId, callId } = body ?? {};
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (typeof businessId !== "string" || !message) return bad("businessId and message are required");
  if (message.length > MAX_MESSAGE) return bad(`Keep messages under ${MAX_MESSAGE} characters.`);
  if (callId !== undefined && !/^web_[\w-]{8,64}$/.test(String(callId))) {
    return bad('callId must be "web_" plus 8 to 64 letters, digits, "-" or "_"');
  }

  try {
    const business = await getBusiness(businessId);
    if (!business) return bad("Business not found", 404);
    const language = body.language ? getLanguage(String(body.language)).code : undefined;

    if (!callId) {
      // Stateless use: the client keeps the history and nothing is logged.
      const history: ChatTurn[] = (Array.isArray(body.history) ? body.history : [])
        .filter(
          (t: ChatTurn) =>
            (t?.role === "user" || t?.role === "assistant") && typeof t.content === "string"
        )
        .slice(-MAX_TURNS)
        .map((t: ChatTurn) => ({ role: t.role, content: t.content.slice(0, 2 * MAX_MESSAGE) }));
      return NextResponse.json(
        await runAgentTurn(business, history, message, { channel: "web", language })
      );
    }

    // Logged use: the server's own transcript is the history, so a visitor
    // can't put words in AIVA's mouth.
    const call = await openConversation({ id: callId, business, channel: "web", language });
    if (call.businessId !== business.id || call.channel !== "web") return bad("Unknown callId", 404);
    if (call.endedAt || call.transcript.length >= 2 * MAX_TURNS) {
      return NextResponse.json({
        reply: "This conversation has ended. Please start a new one.",
        events: ["call_ended"],
        trace: [],
      });
    }
    return NextResponse.json(await takeTurn(business, call, message));
  } catch (err) {
    console.error("chat error", err);
    return bad("Something went wrong", 500);
  }
}
