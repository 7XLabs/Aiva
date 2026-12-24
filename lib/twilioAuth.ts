// Verifies that voice webhooks really come from Twilio (X-Twilio-Signature).
// Without this, anyone who finds your URL could drive your phone agent.
import twilio from "twilio";
import type { NextRequest } from "next/server";
import { appUrl } from "./env";

export function isValidTwilioRequest(
  req: NextRequest,
  form: FormData
): boolean {
  const token = process.env.TWILIO_AUTH_TOKEN;
  // No token: fine on a developer's machine, but in production a forged
  // "From" would let anyone hear and change a customer's bookings.
  if (!token) return process.env.NODE_ENV !== "production";

  const signature = req.headers.get("x-twilio-signature");
  if (!signature) return false;

  const url = `${appUrl(req)}${req.nextUrl.pathname}${req.nextUrl.search}`;
  const params: Record<string, string> = {};
  form.forEach((value, key) => {
    params[key] = String(value);
  });

  return twilio.validateRequest(token, signature, url, params);
}
