// Phone numbers arrive in every shape: E.164 from Twilio, "555 010 1001"
// from speech recognition, "whatsapp:+1555…" from WhatsApp. Everything is
// compared and stored in one normalized form.

export function normalizePhone(raw: string): string {
  const cleaned = raw.replace(/^whatsapp:/i, "").replace(/[^\d+]/g, "");
  if (cleaned.startsWith("+")) return `+${cleaned.slice(1).replace(/\+/g, "")}`;
  const digits = cleaned.replace(/\+/g, "");
  if (!digits) return "";
  if (digits.startsWith("00")) return `+${digits.slice(2)}`;
  const country = process.env.DEFAULT_COUNTRY_CODE?.replace(/\D/g, "") || "1";
  if (digits.length === 10) return `+${country}${digits}`;
  return `+${digits}`;
}

export function samePhone(a: string, b: string): boolean {
  const x = normalizePhone(a);
  return x !== "" && x === normalizePhone(b);
}

// Is this a real caller, as opposed to a withheld number or the web demo?
export function isKnownCaller(phone: string | undefined): phone is string {
  return Boolean(phone && /\d{6,}/.test(phone.replace(/[^\d]/g, "")) && !phone.startsWith("web"));
}
