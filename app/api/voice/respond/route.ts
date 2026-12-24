import { NextRequest, NextResponse } from "next/server";
import {
  askForCallback,
  businessFor,
  endInBackground,
  humanNumber,
  openConversation,
  takeTurn,
} from "@/lib/conversation";
import { newId } from "@/lib/db";
import { phrase } from "@/lib/phrases";
import { isValidTwilioRequest } from "@/lib/twilioAuth";
import { sayAndGather, sayAndHangup, sayAndTransfer, xmlHeaders } from "@/lib/twiml";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_SILENCES = 2;

const twiml = (xml: string) => new NextResponse(xml, { headers: xmlHeaders() });

// Twilio webhook: caller finished speaking; generate AIVA's reply.
export async function POST(req: NextRequest) {
  const form = await req.formData();
  if (!isValidTwilioRequest(req, form)) {
    return new NextResponse("invalid signature", { status: 403 });
  }
  const { searchParams } = req.nextUrl;
  const speech = String(form.get("SpeechResult") ?? "").trim();
  const dialled = String(form.get("To") ?? "");
  const business = await businessFor(searchParams.get("businessId"), dialled);
  if (!business) {
    return twiml(sayAndHangup("Sorry, this line is not configured yet. Goodbye.", "en"));
  }
  const call = await openConversation({
    id: String(form.get("CallSid") || newId("call")),
    business,
    channel: "phone",
    callerPhone: String(form.get("From") ?? "unknown"),
  });
  const actionUrl = `/api/voice/respond?businessId=${business.id}`;

  // Silence: ask again, but don't keep an abandoned line open forever.
  if (!speech) {
    const silences = Number(searchParams.get("silences")) || 0;
    if (silences >= MAX_SILENCES) {
      endInBackground(call.id);
      return twiml(sayAndHangup(phrase("goodbye", call.language), call.language));
    }
    return twiml(
      sayAndGather(
        phrase("stillThere", call.language),
        call.language,
        `${actionUrl}&silences=${silences + 1}`
      )
    );
  }

  const { reply, events, language = call.language } = await takeTurn(business, call, speech);

  if (events.includes("transfer_requested")) {
    const human = humanNumber(business, dialled);
    if (human) return twiml(sayAndTransfer(reply, language, human));
    await askForCallback(business, call);
    endInBackground(call.id);
    return twiml(sayAndHangup(phrase("willCallBack", language), language));
  }
  if (events.includes("call_ended")) {
    // The goodbye must not wait for the post-call analysis.
    endInBackground(call.id);
    return twiml(sayAndHangup(reply, language));
  }
  return twiml(sayAndGather(reply, language, actionUrl));
}
