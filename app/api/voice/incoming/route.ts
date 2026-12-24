import { NextRequest, NextResponse } from "next/server";
import { sign } from "@/lib/auth";
import { getCallerGreetingInfo } from "@/lib/callerMemory";
import { businessFor, openConversation } from "@/lib/conversation";
import { newId } from "@/lib/db";
import { appUrl, env } from "@/lib/env";
import { isKnownCaller } from "@/lib/phone";
import { greeting } from "@/lib/phrases";
import { rateLimit } from "@/lib/rateLimit";
import { RELAY_PATH } from "@/lib/realtime/session";
import { isValidTwilioRequest } from "@/lib/twilioAuth";
import { connectRelay, sayAndGather, sayAndHangup, xmlHeaders } from "@/lib/twiml";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const twiml = (xml: string) => new NextResponse(xml, { headers: xmlHeaders() });

// Twilio webhook: a new call arrives.
// Configure your Twilio number's "A call comes in" to POST here:
//   https://your-domain/api/voice/incoming?businessId=biz_clinic
export async function POST(req: NextRequest) {
  const form = await req.formData();
  if (!isValidTwilioRequest(req, form)) {
    return new NextResponse("invalid signature", { status: 403 });
  }
  const callSid = String(form.get("CallSid") ?? newId("call"));
  const from = String(form.get("From") ?? "unknown");

  const business = await businessFor(
    req.nextUrl.searchParams.get("businessId"),
    String(form.get("To") ?? "")
  );
  if (!business) {
    return twiml(sayAndHangup("Sorry, this line is not configured yet. Goodbye.", "en"));
  }

  // Flood guard: a number hammering the line (robodialers, spam) gets a
  // polite brush-off instead of burning model tokens. 6 calls / 10 min.
  if (isKnownCaller(from) && !rateLimit(`voice:${from}`, 6, 600_000).ok) {
    return twiml(
      sayAndHangup(
        "You've reached us several times in the last few minutes. Please try again a little later. Goodbye.",
        "en"
      )
    );
  }

  // Returning callers get greeted by name, in the language they last spoke.
  const known = await getCallerGreetingInfo(business.id, from);
  const language =
    known.language && business.languages.includes(known.language) ? known.language : "en";
  await openConversation({ id: callSid, business, channel: "phone", callerPhone: from, language });
  const welcome = greeting(business, { name: known.name, language });

  const token = sign("voice", `${callSid}:${business.id}`);
  if (env.hasRealtimeVoice() && token) {
    return twiml(
      connectRelay({
        url: `${appUrl(req).replace(/^http/, "ws")}${RELAY_PATH}`,
        actionUrl: `/api/voice/handoff?businessId=${business.id}`,
        greeting: welcome,
        language,
        languages: business.languages,
        parameters: { businessId: business.id, token },
      })
    );
  }
  return twiml(sayAndGather(welcome, language, `/api/voice/respond?businessId=${business.id}`));
}
