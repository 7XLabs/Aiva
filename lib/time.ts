// Clock helpers that respect each business's own time zone. A salon in Pune
// hosted on a server in Virginia must still know when "tomorrow at 9" is.
import type { Business } from "./types";

type Zoned = Pick<Business, "timezone">;

export interface LocalNow {
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  hours: number; // decimal hours since midnight
  weekday: string; // "Monday"
}

export function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

// The current wall-clock time where the business is. Without a configured
// time zone we fall back to the server's own.
export function businessNow(business: Zoned = {}, now: Date = new Date()): LocalNow {
  const timeZone =
    business.timezone && isValidTimezone(business.timezone) ? business.timezone : undefined;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      weekday: "long",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value])
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
    hours: Number(parts.hour) + Number(parts.minute) / 60,
    weekday: parts.weekday,
  };
}

// Converts a business-local date + time to the matching instant. Two passes
// settle the offset on either side of a daylight-saving change.
export function toInstant(date: string, time: string, business: Zoned = {}): Date {
  const [y, mo, d] = date.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  if (!business.timezone || !isValidTimezone(business.timezone)) {
    return new Date(y, mo - 1, d, h, mi);
  }
  const target = Date.UTC(y, mo - 1, d, h, mi);
  let guess = target;
  for (let i = 0; i < 2; i++) {
    const seen = businessNow(business, new Date(guess));
    const [sy, smo, sd] = seen.date.split("-").map(Number);
    const [sh, smi] = seen.time.split(":").map(Number);
    guess += target - Date.UTC(sy, smo - 1, sd, sh, smi);
  }
  return new Date(guess);
}

// Calendar-safe: rejects 2026-02-31, which a plain regex lets through.
export function isRealDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const d = new Date(`${date}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date;
}

// "9:5" → null, "9:05" → "09:05", "24:00" → null
export function normalizeTime(time: string): string | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!m) return null;
  const h = Number(m[1]);
  if (h > 23 || Number(m[2]) > 59) return null;
  return `${String(h).padStart(2, "0")}:${m[2]}`;
}
