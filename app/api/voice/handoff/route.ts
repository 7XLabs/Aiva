import { NextRequest, NextResponse } from "next/server";
import { askForCallback, businessFor, humanNumber, openConversation } from "@/lib/conversation";
import { newId } from "@/lib/db";
import { phrase } from "@/lib/phrases";
import { isValidTwilioRequest } from "@/lib/twilioAuth";
import { dial, hangup, sayAndGather, sayAndHangup, xmlHeaders } from "@/lib/twiml";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const twiml = (xml: string) => new NextResponse(xml, { headers: xmlHeaders() });

// Twilio calls this when a realtime session is over: hang up, connect a
// person, or — if the websocket broke — carry on turn by turn.
export async function POST(req: NextRequest) {
  const form = await req.formData();
  if (!isValidTwilioRequest(req, form)) {
    return new NextResponse("invalid signature", { status: 403 });
  }
  const dialled = String(form.get("To") ?? "");
  const business = await businessFor(req.nextUrl.searchParams.get("businessId"), dialled);
  if (!business) return twiml(hangup());
  const call = await openConversation({
    id: String(form.get("CallSid") || newId("call")),
    business,
    channel: "phone",
    callerPhone: String(form.get("From") ?? "unknown"),
  });

  if (form.get("SessionStatus") === "failed") {
    console.error("[voice] realtime session failed:", form.get("ErrorCode"), form.get("ErrorMessage"));
    return twiml(
      sayAndGather(
        phrase("stillThere", call.language),
        call.language,
        `/api/voice/respond?businessId=${business.id}`
      )
    );
  }

  let next: string | undefined;
  try {
    next = JSON.parse(String(form.get("HandoffData") ?? "{}")).next;
  } catch {
    // no handoff data: the caller hung up
  }
  if (next !== "transfer") return twiml(hangup());
  const human = humanNumber(business, dialled);
  if (human) return twiml(dial(human));
  await askForCallback(business, call);
  return twiml(sayAndHangup(phrase("willCallBack", call.language), call.language));
}
