// Smart scheduling: one set of rules decides whether a slot can be booked,
// no matter which tool, channel or staff screen is asking.
import { getAppointments, isSlotTaken } from "./db";
import { weeklyHours } from "./hours";
import { intervalsOverlap, toMinutes } from "./overlap";
import { businessNow, isRealDate, normalizeTime } from "./time";
import type { Business } from "./types";

const SLOT_MINUTES = 30;

type Hours = Pick<Business, "hours" | "holidays" | "timezone">;

const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

const weekdayOf = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();

// The widest opening window across the week, in whole hours — used where a
// rough range is enough. Booking decisions use the exact windows instead.
export function parseBookableWindow(hours: string): { open: number; close: number } {
  const windows = weeklyHours(hours).flat();
  if (!windows.length) return { open: 9, close: 18 };
  return {
    open: Math.floor(Math.min(...windows.map((w) => w.open)) / 60),
    close: Math.ceil(Math.max(...windows.map((w) => w.close)) / 60),
  };
}

// Which weekdays the business is open (0 = Sunday).
export function parseOpenDays(hours: string): Set<number> {
  return new Set(
    weeklyHours(hours).flatMap((windows, day) => (windows.length ? [day] : []))
  );
}

// Is the business closed on this date? Checks weekday + explicit holidays.
export function isClosedOn(
  business: Pick<Business, "hours" | "holidays">,
  date: string
): boolean {
  if (business.holidays?.includes(date)) return true;
  return weeklyHours(business.hours)[weekdayOf(date)].length === 0;
}

// Today's date (YYYY-MM-DD) where the business is. toISOString() would give
// the UTC date, which is already tomorrow in the evening west of UTC.
export function localDateString(
  now: Date = new Date(),
  business: Pick<Business, "timezone"> = {}
): string {
  return businessNow(business, now).date;
}

// Is the business open at this moment? Drives after-hours call behavior.
export function isOpenNow(business: Hours, now: Date = new Date()): boolean {
  const local = businessNow(business, now);
  if (isClosedOn(business, local.date)) return false;
  const minutes = toMinutes(local.time);
  return weeklyHours(business.hours)[weekdayOf(local.date)].some(
    (w) => minutes >= w.open && minutes < w.close
  );
}

export type SlotCheck =
  | { ok: true; date: string; time: string }
  | {
      ok: false;
      reason: "format" | "past" | "closed" | "hours" | "taken";
      // Written for the model: what went wrong and what to do about it.
      message: string;
    };

// The rules that don't need the calendar: a real, future, open-hours time.
export function checkTime(
  business: Business,
  rawDate: string,
  rawTime: string,
  durationMinutes = 30,
  now: Date = new Date()
): SlotCheck {
  const date = rawDate.trim();
  const time = normalizeTime(rawTime);
  if (!isRealDate(date) || !time) {
    return {
      ok: false,
      reason: "format",
      message: `Invalid date or time format (got date="${rawDate}", time="${rawTime}"). Use a real date as YYYY-MM-DD and 24h HH:mm, then try again.`,
    };
  }

  const local = businessNow(business, now);
  if (date < local.date || (date === local.date && time <= local.time)) {
    return {
      ok: false,
      reason: "past",
      message: `${date} ${time} is in the past (it is now ${local.date} ${local.time}). Ask the caller for a future time.`,
    };
  }

  if (isClosedOn(business, date)) {
    const holiday = business.holidays?.includes(date) ? "; marked as a holiday" : "";
    return {
      ok: false,
      reason: "closed",
      message: `${business.name} is closed on ${date} (hours: ${business.hours}${holiday}). Offer the next open day instead.`,
    };
  }

  const windows = weeklyHours(business.hours)[weekdayOf(date)];
  const start = toMinutes(time);
  const end = start + durationMinutes;
  const window = windows.find((w) => start >= w.open && start < w.close);
  const open = windows.map((w) => `${clock(w.open)}–${clock(w.close)}`).join(" and ");
  if (!window) {
    return {
      ok: false,
      reason: "hours",
      message: `${time} is outside opening hours (${open} on ${date}). Offer a time within them.`,
    };
  }
  // Diners may sit past last seating, and overnight businesses run past
  // midnight; everyone else has to finish before closing.
  if (end > window.close && window.close < 1440 && business.type !== "restaurant") {
    return {
      ok: false,
      reason: "hours",
      message: `This takes ${durationMinutes} minutes and would run outside opening hours (${open} on ${date}). The latest start is ${clock(
        Math.max(window.open, window.close - durationMinutes)
      )}.`,
    };
  }
  return { ok: true, date, time };
}

// Full check, including conflicts with existing bookings.
export async function checkSlot(
  business: Business,
  date: string,
  time: string,
  durationMinutes = 30,
  ignoreAppointmentId?: string
): Promise<SlotCheck> {
  const check = checkTime(business, date, time, durationMinutes);
  if (!check.ok) return check;
  if (
    await isSlotTaken(business.id, check.date, check.time, durationMinutes, ignoreAppointmentId)
  ) {
    return {
      ok: false,
      reason: "taken",
      message: `The ${check.date} ${check.time} slot is already taken (this needs ${durationMinutes} min). Apologize and offer another time (use find_free_slots).`,
    };
  }
  return check;
}

// Start times that are genuinely bookable for this duration — every slot
// returned here is one book_appointment will accept.
export async function findFreeSlots(
  business: Business,
  date: string,
  limit = 4,
  durationMinutes = SLOT_MINUTES
): Promise<string[]> {
  if (!isRealDate(date) || isClosedOn(business, date)) return [];
  const booked = (await getAppointments(business.id)).filter(
    (a) => a.date === date && a.status === "confirmed"
  );

  const free: string[] = [];
  for (const w of weeklyHours(business.hours)[weekdayOf(date)]) {
    for (let m = w.open; m < w.close && free.length < limit; m += SLOT_MINUTES) {
      const time = clock(m);
      if (!checkTime(business, date, time, durationMinutes).ok) continue;
      const clash = booked.some((a) =>
        intervalsOverlap(time, durationMinutes, a.time, a.durationMinutes ?? 30)
      );
      if (!clash) free.push(time);
    }
  }
  return free;
}

const SUGGESTIONS = 6;

// A handful of slots worth reading out: the ones closest to what the caller
// asked for, or a spread over the day when they have no preference.
export async function suggestSlots(
  business: Business,
  date: string,
  durationMinutes?: number,
  nearTime?: string
): Promise<{ slots: string[]; more: boolean }> {
  const all = await findFreeSlots(business, date, Infinity, durationMinutes);
  const near = nearTime ? normalizeTime(nearTime) : null;
  if (all.length <= SUGGESTIONS) return { slots: all, more: false };
  if (near) {
    const away = (t: string) => Math.abs(toMinutes(t) - toMinutes(near));
    const closest = [...all].sort((a, b) => away(a) - away(b)).slice(0, SUGGESTIONS);
    return { slots: closest.sort(), more: true };
  }
  // Open around the clock? Nobody wants to be offered 3 AM.
  const daytime = all.length > 32 ? all.filter((t) => t >= "08:00" && t <= "20:00") : all;
  const pool = daytime.length ? daytime : all;
  const step = (pool.length - 1) / (SUGGESTIONS - 1);
  const slots = Array.from({ length: SUGGESTIONS }, (_, i) => pool[Math.round(i * step)]);
  return { slots: [...new Set(slots)], more: true };
}
