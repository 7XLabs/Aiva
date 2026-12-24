import { NextRequest, NextResponse } from "next/server";
import { endInBackground } from "@/lib/conversation";
import { isValidTwilioRequest } from "@/lib/twilioAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const FINISHED = ["completed", "busy", "failed", "no-answer", "canceled"];

// Twilio status callback: fires when the call actually ends. Finalizes calls
// that never said goodbye — without this they would stay in progress forever
// and never get analyzed. Configure it on the Twilio number as the
// "Call status changes" webhook.
export async function POST(req: NextRequest) {
  const form = await req.formData();
  if (!isValidTwilioRequest(req, form)) {
    return new NextResponse("invalid signature", { status: 403 });
  }
  const callSid = String(form.get("CallSid") ?? "");
  if (callSid && FINISHED.includes(String(form.get("CallStatus") ?? ""))) endInBackground(callSid);
  return NextResponse.json({ ok: true });
}
