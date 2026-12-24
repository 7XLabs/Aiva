// What happens when the model calls a tool. The rule here: never trust the
// model to have validated anything. Every handler re-checks its input and, on
// failure, answers with instructions the model can act on in the same turn.
import {
  addActionItem,
  addAppointment,
  addOrder,
  addWaitlistEntry,
  getAppointment,
  newId,
  withCalendarLock,
} from "../db";
import { inBackground } from "../background";
import { cancelAppointment, moveAppointment, upcomingFor } from "../bookings";
import { LANGUAGES } from "../languages";
import { formatMoney } from "../money";
import { isKnownCaller, normalizePhone, samePhone } from "../phone";
import { occurrenceDates } from "../recurrence";
import { checkSlot, isClosedOn, localDateString, suggestSlots } from "../slots";
import { canSendSms, sendSms } from "../sms";
import { bookingConfirmationSms, orderConfirmationSms } from "../smsTemplates";
import { isRealDate } from "../time";
import type { Appointment, Business, Channel, Order, OrderItem } from "../types";
import { emitWebhook } from "../webhooks";

export { agentTools } from "./definitions";

export type AgentEvent =
  | "appointment_booked"
  | "order_taken"
  | "transfer_requested"
  | "callback_logged"
  | "appointment_cancelled"
  | "appointment_rescheduled"
  | "call_ended";

export interface ToolOutcome {
  result: string;
  isError?: boolean;
  // The caller's language, when the agent switches it mid-call.
  language?: string;
  // Signals the caller-facing pipeline (voice webhook / demo) about side effects.
  event?: AgentEvent;
}

export interface ToolContext {
  language?: string; // current conversation language for localized SMS
  // The number the caller is actually calling or texting from. Set only when
  // the carrier vouches for it — never from something the caller said.
  callerPhone?: string;
  channel?: Channel;
}

type Input = Record<string, unknown>;
type Handler = (business: Business, input: Input, ctx: ToolContext) => Promise<ToolOutcome>;

const fail = (result: string): ToolOutcome => ({ result, isError: true });
const text = (value: unknown) => (value == null ? "" : String(value).trim());
const words = (s: string): string[] =>
  s.toLowerCase().normalize("NFKD").match(/[\p{L}\p{N}]+/gu) ?? [];

// Tells the model the truth about texts, so it never promises one that isn't
// coming.
const smsNote = (phone: string, sent: string) =>
  canSendSms(phone) ? sent : "No text message is sent, so don't promise one.";

// The number to file things under: what the caller gave us, or else the line
// they are calling from.
function customerPhone(input: Input, ctx: ToolContext): string {
  const given = normalizePhone(text(input.customer_phone));
  if (isKnownCaller(given)) return given;
  return ctx.callerPhone && isKnownCaller(ctx.callerPhone) ? normalizePhone(ctx.callerPhone) : "";
}

const NO_PHONE = fail("A phone number is needed. Ask the caller for the best number to reach them.");
const NO_NAME = fail("A name is needed. Ask the caller who this is for.");

// Finds the service the caller means: exact name first, then a unique
// partial match ("haircut" → "Haircut & Styling").
export function findService(business: Business, name: string) {
  const wanted = name.toLowerCase().trim();
  if (!wanted) return undefined;
  const exact = business.services.find((s) => s.name.toLowerCase() === wanted);
  if (exact) return exact;
  const partial = business.services.filter((s) => {
    const have = s.name.toLowerCase();
    return have.includes(wanted) || wanted.includes(have);
  });
  return partial.length === 1 ? partial[0] : undefined;
}

function unknownService(business: Business, name: string): ToolOutcome {
  const rooms = business.rooms?.length
    ? " Room reservations are handled by staff: use request_callback with the dates and room type."
    : "";
  return fail(
    `"${name}" is not a service here. Available: ${business.services
      .map((s) => s.name)
      .join(", ")}. Clarify with the caller and use an exact name.${rooms}`
  );
}

const findOwn = async (business: Business, id: string): Promise<Appointment | null> => {
  const appt = id ? await getAppointment(id) : undefined;
  return appt && appt.businessId === business.id && appt.status === "confirmed" ? appt : null;
};
const NOT_FOUND = fail("Appointment not found. Use lookup_my_appointments first.");

const handlers: Record<string, Handler> = {
  async check_availability(business, input) {
    const service = findService(business, text(input.service_name));
    const check = await checkSlot(
      business,
      text(input.date),
      text(input.time),
      service?.durationMinutes ?? 30
    );
    return check.ok
      ? { result: `The slot on ${check.date} at ${check.time} is available.` }
      : { result: check.message, isError: check.reason === "format" };
  },

  async find_free_slots(business, input) {
    const date = text(input.date);
    if (!isRealDate(date)) return fail(`"${date}" is not a valid date. Use YYYY-MM-DD.`);
    const service = findService(business, text(input.service_name));
    const { slots, more } = await suggestSlots(
      business,
      date,
      service?.durationMinutes,
      text(input.near_time)
    );
    if (slots.length) {
      return {
        result: `Free slots on ${date}: ${slots.join(", ")}.${
          more ? " Other times are free too: use check_availability for a specific one." : ""
        }`,
      };
    }
    return {
      result: isClosedOn(business, date)
        ? `${business.name} is closed on ${date} (hours: ${business.hours}). Suggest another day.`
        : `No free slots remain on ${date}. Suggest another day or the waitlist.`,
    };
  },

  async book_appointment(business, input, ctx) {
    const name = text(input.service_name);
    const service = findService(business, name);
    if (!service && business.services.length) return unknownService(business, name);
    const duration = service?.durationMinutes ?? 30;
    const customer = text(input.customer_name);

    // Check and write under one lock: of two callers racing for the same
    // slot, exactly one gets it.
    const outcome = await withCalendarLock(business.id, async () => {
      const check = await checkSlot(business, text(input.date), text(input.time), duration);
      if (!check.ok) return fail(check.message);
      if (!customer) return NO_NAME;
      const phone = customerPhone(input, ctx);
      if (!phone) return NO_PHONE;
      return addAppointment({
        id: newId("appt"),
        businessId: business.id,
        customerName: customer,
        customerPhone: phone,
        serviceId: service?.id ?? "custom",
        serviceName: service?.name ?? name,
        date: check.date,
        time: check.time,
        durationMinutes: duration,
        status: "confirmed",
        notes: text(input.notes) || undefined,
        createdAt: new Date().toISOString(),
      });
    });
    if ("result" in outcome) return outcome;

    const appt = outcome;
    inBackground(() =>
      sendSms(
        appt.customerPhone,
        bookingConfirmationSms(ctx.language ?? "en", {
          business: business.name,
          service: appt.serviceName,
          date: appt.date,
          time: appt.time,
          ref: appt.id,
        })
      )
    );
    emitWebhook(business, "appointment.booked", {
      id: appt.id,
      customer: appt.customerName,
      phone: appt.customerPhone,
      service: appt.serviceName,
      date: appt.date,
      time: appt.time,
    });
    return {
      result: `Appointment confirmed: ${appt.serviceName} on ${appt.date} at ${appt.time}. Reference: ${appt.id}. ${smsNote(appt.customerPhone, "An SMS confirmation is on its way.")}`,
      event: "appointment_booked",
    };
  },

  async book_recurring_appointment(business, input, ctx) {
    const name = text(input.service_name);
    const service = findService(business, name);
    if (!service && business.services.length) return unknownService(business, name);
    const customer = text(input.customer_name);
    if (!customer) return NO_NAME;
    const phone = customerPhone(input, ctx);
    if (!phone) return NO_PHONE;

    const firstDate = text(input.first_date);
    if (!isRealDate(firstDate)) return fail(`"${firstDate}" is not a valid date. Use YYYY-MM-DD.`);
    const recurrence = input.recurrence === "biweekly" ? "biweekly" : "weekly";
    const duration = service?.durationMinutes ?? 30;
    const seriesId = newId("series");
    const booked: string[] = [];
    const skipped: string[] = [];
    let time = text(input.time);
    let why = "";

    await withCalendarLock(business.id, async () => {
      for (const date of occurrenceDates(firstDate, recurrence, 4)) {
        const check = await checkSlot(business, date, time, duration);
        if (!check.ok) {
          skipped.push(date);
          why ||= check.message;
          continue;
        }
        time = check.time;
        await addAppointment({
          id: newId("appt"),
          businessId: business.id,
          customerName: customer,
          customerPhone: phone,
          serviceId: service?.id ?? "custom",
          serviceName: service?.name ?? name,
          date,
          time,
          durationMinutes: duration,
          status: "confirmed",
          createdAt: new Date().toISOString(),
          seriesId,
          recurrence,
        });
        booked.push(date);
      }
    });
    if (!booked.length) {
      return fail(`None of the next 4 ${recurrence} occurrences could be booked. ${why}`);
    }

    inBackground(() =>
      sendSms(
        phone,
        `${business.name}: your ${recurrence} ${service?.name ?? name} at ${time} is set for: ${booked.join(", ")}.`
      )
    );
    emitWebhook(business, "appointment.booked", {
      seriesId,
      recurrence,
      dates: booked,
      time,
      customer,
    });
    return {
      result: `Standing booking created (${recurrence} at ${time}): ${booked.join(", ")}.${
        skipped.length ? ` Could not book ${skipped.join(", ")} (closed or taken) — mention this.` : ""
      } ${smsNote(phone, "An SMS confirmation is on its way.")}`,
      event: "appointment_booked",
    };
  },

  async take_order(business, input, ctx) {
    if (!business.menu?.length) {
      return fail(
        `${business.name} is a ${business.type} and does not take food orders. Offer to book an appointment instead.`
      );
    }
    const raw = Array.isArray(input.items) ? (input.items as Input[]) : [];
    if (!raw.length) return fail("The order has no items. Ask what the caller would like.");
    const address = text(input.address);
    if (input.order_type === "delivery" && !address) {
      return fail("Delivery orders need an address. Ask the caller for their delivery address.");
    }

    // Items that aren't on the menu are rejected instead of being priced at
    // zero — the model has to clarify with the caller.
    const available = business.menu.filter((m) => m.available);
    const unmatched: string[] = [];
    const items: OrderItem[] = [];
    for (const it of raw) {
      const name = text(it.name);
      const menuItem = available.find((m) => m.name.toLowerCase() === name.toLowerCase());
      if (!menuItem) {
        unmatched.push(name || "(unnamed)");
        continue;
      }
      const quantity = Number(it.quantity);
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
        return fail(`The quantity for ${menuItem.name} must be a whole number from 1 to 100. Ask again.`);
      }
      items.push({
        name: menuItem.name,
        quantity,
        price: menuItem.price,
        notes: text(it.notes) || undefined,
      });
    }
    if (unmatched.length) {
      return fail(
        `These items are not on the menu: ${unmatched.join(", ")}. Available items: ${available
          .map((m) => m.name)
          .join(", ")}. Clarify with the caller, then place the order again with exact menu names.`
      );
    }
    const customer = text(input.customer_name);
    if (!customer) return NO_NAME;
    const phone = customerPhone(input, ctx);
    if (!phone) return NO_PHONE;

    const total = Math.round(items.reduce((sum, it) => sum + it.price * it.quantity, 0) * 100) / 100;
    const order: Order = await addOrder({
      id: newId("ord"),
      businessId: business.id,
      customerName: customer,
      customerPhone: phone,
      items,
      total,
      type: input.order_type === "delivery" ? "delivery" : "pickup",
      address: address || undefined,
      status: "pending",
      createdAt: new Date().toISOString(),
    });
    inBackground(() =>
      sendSms(
        phone,
        orderConfirmationSms(ctx.language ?? "en", {
          business: business.name,
          ref: order.id,
          total,
          currency: business.currency,
          type: order.type,
          etaMinutes: order.type === "delivery" ? 40 : 20,
        })
      )
    );
    emitWebhook(business, "order.placed", {
      id: order.id,
      customer,
      phone,
      items,
      total,
      type: order.type,
      address: order.address,
    });
    return {
      result: `Order placed. Total is ${formatMoney(total, business)}. Reference: ${order.id}. ${smsNote(phone, "An SMS confirmation is on its way.")}`,
      event: "order_taken",
    };
  },

  async lookup_my_appointments(business, input, ctx) {
    const phone = customerPhone(input, ctx);
    if (!phone) return NO_PHONE;
    const upcoming = await upcomingFor(business, phone);

    // Someone else's number isn't proof of identity. Unless the carrier says
    // the caller is on that line, they also have to know the name.
    const onThatLine = Boolean(ctx.callerPhone && samePhone(ctx.callerPhone, phone));
    const given = words(text(input.customer_name));
    const visible = onThatLine
      ? upcoming
      : upcoming.filter((a) => words(a.customerName).some((w) => w.length > 1 && given.includes(w)));

    if (!visible.length) {
      if (!onThatLine && !given.length) {
        return fail(
          "To protect customers' privacy, ask for the name on the booking, then look it up again with customer_name."
        );
      }
      return {
        result: `No upcoming appointments match ${phone}${given.length ? " and that name" : ""}. Offer to book a new one.`,
      };
    }
    return {
      result: `Upcoming appointments: ${visible
        .map((a) => `[id=${a.id}] ${a.serviceName} on ${a.date} at ${a.time}`)
        .join("; ")}. Confirm with the caller which one they mean before changing anything.`,
    };
  },

  async cancel_appointment(business, input) {
    const existing = await findOwn(business, text(input.appointment_id));
    if (!existing) return NOT_FOUND;
    const cancelled = await cancelAppointment(business, existing.id, { tellCustomer: true });
    if (!cancelled) return NOT_FOUND;
    const { appt } = cancelled;
    return {
      result: `Cancelled ${appt.serviceName} on ${appt.date} at ${appt.time}. The slot is now free.`,
      event: "appointment_cancelled",
    };
  },

  async reschedule_appointment(business, input) {
    const existing = await findOwn(business, text(input.appointment_id));
    if (!existing) return NOT_FOUND;

    const outcome = await moveAppointment(
      business,
      existing,
      text(input.new_date),
      text(input.new_time)
    );
    if ("problem" in outcome) return fail(outcome.problem);
    const { moved } = outcome;
    return {
      result: `Rescheduled to ${moved.date} at ${moved.time}. ${smsNote(moved.customerPhone, "An SMS confirmation is on its way.")}`,
      event: "appointment_rescheduled",
    };
  },

  async join_waitlist(business, input, ctx) {
    const date = text(input.date);
    if (!isRealDate(date) || date < localDateString(new Date(), business)) {
      return fail(`"${date}" is not a valid future date. Use YYYY-MM-DD.`);
    }
    const customer = text(input.customer_name);
    if (!customer) return NO_NAME;
    const phone = customerPhone(input, ctx);
    if (!phone) return NO_PHONE;
    await addWaitlistEntry({
      id: newId("wait"),
      businessId: business.id,
      customerName: customer,
      customerPhone: phone,
      serviceName: findService(business, text(input.service_name))?.name ?? text(input.service_name),
      date,
      status: "waiting",
      createdAt: new Date().toISOString(),
    });
    return {
      result: `Added to the waitlist for ${date}. ${
        canSendSms(phone)
          ? "Tell the caller they'll get a text automatically if a slot opens up."
          : "Tell the caller the staff will contact them if a slot opens up."
      }`,
    };
  },

  async request_callback(business, input, ctx) {
    const summary = text(input.summary);
    if (!summary) return fail("Describe in one sentence what the staff should do.");
    const phone = customerPhone(input, ctx) || undefined;
    await addActionItem({
      id: newId("task"),
      businessId: business.id,
      text: summary,
      customerPhone: phone,
      done: false,
      createdAt: new Date().toISOString(),
    });
    emitWebhook(business, "callback.requested", { summary, phone });
    return {
      result: phone
        ? "Callback request logged for the staff. Tell the caller someone will get back to them soon."
        : "Logged for the staff, but without a phone number. Ask the caller for one and log it again if they want a call back.",
      event: "callback_logged",
    };
  },

  async set_language(_business, input) {
    const language = LANGUAGES.find((l) => l.code === text(input.language).toLowerCase());
    if (!language) {
      return fail(`Unsupported language. Use one of: ${LANGUAGES.map((l) => l.code).join(", ")}.`);
    }
    return {
      result: `Line switched to ${language.name}. Continue the conversation in that language.`,
      language: language.code,
    };
  },

  async transfer_to_human(business, input, ctx) {
    if (ctx.channel && ctx.channel !== "phone") {
      // There's no line to transfer in a chat window or a text thread.
      const logged = await handlers.request_callback(
        business,
        { summary: `Wants to talk to a person: ${text(input.reason) || "no reason given"}` },
        ctx
      );
      return {
        ...logged,
        result: `A live transfer isn't possible on this channel, so a callback was logged instead. ${
          customerPhone(input, ctx)
            ? "Tell the caller someone will call them back."
            : `Ask for a number to call back, or give them ours: ${business.phone}.`
        }`,
      };
    }
    return {
      result: "Transfer initiated. Tell the caller you are connecting them to a staff member.",
      event: "transfer_requested",
    };
  },

  async end_call() {
    return { result: "The line closes after your next reply. Say a short goodbye.", event: "call_ended" };
  },
};

export async function executeTool(
  business: Business,
  name: string,
  input: Input,
  ctx: ToolContext = {}
): Promise<ToolOutcome> {
  const handler = Object.hasOwn(handlers, name) ? handlers[name] : undefined;
  if (!handler) return fail(`Unknown tool: ${name}`);
  try {
    return await handler(business, input ?? {}, ctx);
  } catch (err) {
    // Details go to the log; the model (and so the caller) only hears that it
    // didn't work.
    console.error(`[tool ${name}]`, err);
    return fail("That didn't go through because of a technical problem. Apologize and offer a callback.");
  }
}
