// RFC 5545 iCalendar: single events to download, and a feed Google, Apple and
// Outlook calendars can subscribe to.
import { toInstant } from "./time";
import type { Appointment, Business } from "./types";

const escape = (s: string) =>
  s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

const compact = (iso: string) => iso.replace(/[-:]/g, "").slice(0, 15);

// Lines longer than 75 bytes must be folded, without splitting a character.
function fold(line: string): string {
  const out: string[] = [];
  let current = "";
  for (const char of line) {
    if (Buffer.byteLength(current + char) > (out.length ? 74 : 75)) {
      out.push(current);
      current = "";
    }
    current += char;
  }
  return [...out, current].join("\r\n ");
}

function event(appt: Appointment, business: Business): string[] {
  const minutes =
    appt.durationMinutes ??
    business.services.find((s) => s.id === appt.serviceId)?.durationMinutes ??
    30;
  // With a time zone we can state the exact moment. Without one, a "floating"
  // time (no Z) shows the same wall-clock hour on every device.
  const stamp = (offset: number) => {
    const at = business.timezone
      ? toInstant(appt.date, appt.time, business)
      : new Date(`${appt.date}T${appt.time.padStart(5, "0")}:00Z`);
    return `${compact(new Date(at.getTime() + offset * 60_000).toISOString())}${business.timezone ? "Z" : ""}`;
  };
  return [
    "BEGIN:VEVENT",
    `UID:${appt.id}@aiva`,
    `DTSTAMP:${compact(new Date(appt.createdAt).toISOString())}Z`,
    `DTSTART:${stamp(0)}`,
    `DTEND:${stamp(minutes)}`,
    `SUMMARY:${escape(`${appt.serviceName} — ${business.name}`)}`,
    `DESCRIPTION:${escape(`Booked by AIVA for ${appt.customerName} (${appt.customerPhone}). Ref ${appt.id}.`)}`,
    `LOCATION:${escape(business.address)}`,
    "STATUS:CONFIRMED",
    "END:VEVENT",
  ];
}

export function appointmentsToIcs(appointments: Appointment[], business: Business): string {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//AIVA//AI Voice Agent//EN",
    `X-WR-CALNAME:${escape(`${business.name} (AIVA)`)}`,
    ...appointments.flatMap((a) => event(a, business)),
    "END:VCALENDAR",
  ]
    .map(fold)
    .join("\r\n");
}

export const appointmentToIcs = (appt: Appointment, business: Business) =>
  appointmentsToIcs([appt], business);
