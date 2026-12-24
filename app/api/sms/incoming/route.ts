import { NextRequest, NextResponse } from "next/server";
import { inBackground } from "@/lib/background";
import { cancelAppointment, nextAppointmentFor } from "@/lib/bookings";
import { businessFor, endInBackground, openConversation, takeTurn } from "@/lib/conversation";
import { env } from "@/lib/env";
import { isKnownCaller, normalizePhone } from "@/lib/phone";
import { rateLimit } from "@/lib/rateLimit";
import { localDateString } from "@/lib/slots";
import { sendSms } from "@/lib/sms";
import { isValidTwilioRequest } from "@/lib/twilioAuth";
import { messageResponse, xmlHeaders } from "@/lib/twiml";
import type { Business, CallLog } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const reply = (text?: string) => new NextResponse(messageResponse(text), { headers: xmlHeaders() });

// Twilio messaging webhook for SMS and WhatsApp. Customers can simply write
// to the business: AIVA answers, books and orders as it does on the phone.
export async function POST(req: NextRequest) {
  const form = await req.formData();
  if (!isValidTwilioRequest(req, form)) {
    return new NextResponse("invalid signature", { status: 403 });
  }
  const sender = String(form.get("From") ?? "");
  const to = String(form.get("To") ?? "");
  const body = String(form.get("Body") ?? "").trim().slice(0, 1600);
  const channel = sender.startsWith("whatsapp:") ? "whatsapp" : "sms";
  if (!isKnownCaller(sender) || !body) {
    return reply("Sorry, we couldn't read that message. Please write it as text.");
  }
  // Twilio handles opt-outs itself; answering one would be rude.
  if (/^\s*(stop|stopall|unsubscribe|end|quit|start|unstop)\s*$/i.test(body)) return reply();

  const from = normalizePhone(sender);
  const business = await businessFor(req.nextUrl.searchParams.get("businessId"), to);
  if (!business) return reply("This number isn't set up yet.");
  if (!rateLimit(`text:${from}`, 30, 600_000).ok) return reply();

  // The keyword our confirmation texts mention works without any AI.
  if (/^\s*cancel\s*$/i.test(body)) {
    const appt = await nextAppointmentFor(business, from);
    if (!appt) return reply(`${business.name}: we found no upcoming appointment for this number.`);
    await cancelAppointment(business, appt.id);
    return reply(
      `${business.name}: your ${appt.serviceName} on ${appt.date} at ${appt.time} is cancelled. Write or call us anytime to rebook.`
    );
  }

  // One conversation per customer and day.
  const call = await openConversation({
    id: `${channel}_${business.id}_${from.slice(1)}_${localDateString(new Date(), business)}`,
    business,
    channel,
    callerPhone: from,
  });

  // Twilio gives up after 15 seconds, which a booking with several steps can
  // exceed. With credentials we reply through the API and answer it at once.
  if (env.hasTwilio()) {
    inBackground(async () => {
      const text = await answer(business, call, body);
      await sendSms(from, text, channel === "whatsapp" ? { whatsappFrom: to } : { smsFrom: to });
    });
    return reply();
  }
  return reply(await answer(business, call, body));
}

async function answer(business: Business, call: CallLog, body: string): Promise<string> {
  const { reply, events } = await takeTurn(business, call, body);
  if (events.includes("call_ended")) endInBackground(call.id);
  return reply;
}
