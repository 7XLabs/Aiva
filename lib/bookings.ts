// Changing an existing booking, whoever asks for it: AIVA on a call, a
// customer texting CANCEL, or staff in the dashboard. Everyone gets the same
// checks, the same messages and the same webhooks.
import { inBackground } from "./background";
import {
  cancelAndPromoteWaitlist,
  findAppointmentsByPhone,
  rescheduleAppointment,
  withCalendarLock,
} from "./db";
import { checkSlot, localDateString, type SlotCheck } from "./slots";
import { sendSms } from "./sms";
import type { Appointment, Business } from "./types";
import { emitWebhook } from "./webhooks";

const details = (a: Appointment) => ({
  id: a.id,
  customer: a.customerName,
  service: a.serviceName,
  date: a.date,
  time: a.time,
});

export async function upcomingFor(business: Business, phone: string): Promise<Appointment[]> {
  const today = localDateString(new Date(), business);
  return (await findAppointmentsByPhone(business.id, phone))
    .filter((a) => a.status === "confirmed" && a.date >= today)
    .sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
}

export const nextAppointmentFor = async (business: Business, phone: string) =>
  (await upcomingFor(business, phone))[0] as Appointment | undefined;

export async function cancelAppointment(
  business: Business,
  id: string,
  opts: { tellCustomer?: boolean } = {}
) {
  const { appt, promoted } = await cancelAndPromoteWaitlist(id);
  if (!appt) return undefined;
  if (opts.tellCustomer) {
    inBackground(() =>
      sendSms(
        appt.customerPhone,
        `${business.name}: your ${appt.serviceName} on ${appt.date} at ${appt.time} has been cancelled. Call us anytime to rebook.`
      )
    );
  }
  if (promoted) {
    inBackground(() =>
      sendSms(
        promoted.customerPhone,
        `Good news from ${business.name}! A slot just opened on ${appt.date} at ${appt.time}. Call us to grab it — first come, first served.`
      )
    );
  }
  emitWebhook(business, "appointment.cancelled", details(appt));
  return { appt, waitlistNotified: Boolean(promoted) };
}

export async function moveAppointment(
  business: Business,
  appt: Appointment,
  date: string,
  time: string,
  // Staff may squeeze someone in after hours; callers may not.
  allow: Extract<SlotCheck, { ok: false }>["reason"][] = []
): Promise<{ moved: Appointment } | { problem: string }> {
  type Outcome = { moved: Appointment } | { problem: string };
  const outcome = await withCalendarLock(business.id, async (): Promise<Outcome> => {
    // Moving 10:00 → 10:15 must not clash with itself.
    const check = await checkSlot(business, date, time, appt.durationMinutes ?? 30, appt.id);
    if (!check.ok && !allow.includes(check.reason)) return { problem: check.message };
    const to = check.ok ? check : { date: date.trim(), time: time.trim().padStart(5, "0") };
    const moved = await rescheduleAppointment(appt.id, to.date, to.time);
    return moved ? { moved } : { problem: "That appointment no longer exists." };
  });
  if ("moved" in outcome) {
    const { moved } = outcome;
    inBackground(() =>
      sendSms(
        moved.customerPhone,
        `${business.name}: your ${moved.serviceName} has been moved to ${moved.date} at ${moved.time}. Ref ${moved.id}.`
      )
    );
    emitWebhook(business, "appointment.rescheduled", details(moved));
  }
  return outcome;
}
