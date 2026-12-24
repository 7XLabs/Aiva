// SMS confirmations & reminders via Twilio. Degrades gracefully when Twilio
// credentials aren't configured (returns false instead of throwing).
import twilio from "twilio";
import { isKnownCaller, normalizePhone } from "./phone";
import { rateLimit } from "./rateLimit";

function getClient() {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!sid || !token || !process.env.TWILIO_PHONE_NUMBER) return null;
  return twilio(sid, token);
}

export { normalizePhone };

export function canSendSms(phone: string): boolean {
  return isKnownCaller(phone) && getClient() !== null;
}

// Ten texts an hour to one number is plenty; more means someone is using the
// public chat to spam a stranger at your expense.
const MAX_PER_HOUR = 10;

export async function sendSms(
  rawTo: string,
  body: string,
  // Replies must come from the number the customer wrote to.
  replyFrom?: { whatsappFrom: string } | { smsFrom: string }
): Promise<boolean> {
  // Web visitors and withheld numbers have nothing to text.
  if (!isKnownCaller(rawTo)) return false;
  const to = normalizePhone(rawTo);
  const client = getClient();
  if (!client) {
    if (process.env.NODE_ENV !== "test") {
      console.log(`[sms skipped — no Twilio creds] to=${to}: ${body}`);
    }
    return false;
  }
  if (!replyFrom && !rateLimit(`sms:${to}`, MAX_PER_HOUR, 3_600_000).ok) {
    console.warn(`[sms skipped — hourly limit reached] to=${to}`);
    return false;
  }
  const whatsapp = replyFrom && "whatsappFrom" in replyFrom;
  const from = !replyFrom
    ? process.env.TWILIO_PHONE_NUMBER!
    : normalizePhone(whatsapp ? replyFrom.whatsappFrom : replyFrom.smsFrom);
  try {
    await client.messages.create({
      to: whatsapp ? `whatsapp:${to}` : to,
      from: whatsapp ? `whatsapp:${from}` : from,
      body,
    });
    return true;
  } catch (err) {
    console.error("sms send failed", err);
    return false;
  }
}
