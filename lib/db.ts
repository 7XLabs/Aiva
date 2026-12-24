// The data layer everything else talks to. Which database sits underneath
// (JSON file or Postgres) is decided in lib/store.
import { randomBytes } from "crypto";
import { samePhone } from "./phone";
import { intervalsOverlap } from "./overlap";
import { store } from "./store";
import type { Kind, StoredRecord } from "./store/types";
import type {
  ActionItem,
  Appointment,
  Business,
  CallLog,
  Order,
  WaitlistEntry,
} from "./types";

export function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${randomBytes(4).toString("hex")}`;
}

// Read-modify-write under a lock, so two staff members (or a staff member and
// a caller) can't overwrite each other's change.
async function edit<T extends StoredRecord>(
  kind: Kind,
  id: string,
  change: (record: T) => void
): Promise<T | undefined> {
  return store().withLock(`${kind}:${id}`, async () => {
    const record = await store().get<T>(kind, id);
    if (!record) return undefined;
    change(record);
    return store().put(kind, record);
  });
}

// ---------- Businesses ----------
export const getBusinesses = () => store().list<Business>("business");

export const getBusiness = (id: string) => store().get<Business>("business", id);

export const addBusiness = (business: Business) => store().put("business", business);

export async function updateBusiness(business: Business) {
  if (!(await getBusiness(business.id))) {
    throw new Error(`Business not found: ${business.id}`);
  }
  return store().put("business", business);
}

// ---------- Appointments ----------
export const getAppointments = (businessId?: string) =>
  store().list<Appointment>("appointment", businessId);

export const getAppointment = (id: string) => store().get<Appointment>("appointment", id);

export const addAppointment = (appt: Appointment) => store().put("appointment", appt);

// Everything that checks a business's calendar and then writes to it runs in
// here, one at a time per business.
export const withCalendarLock = <T>(businessId: string, fn: () => Promise<T>) =>
  store().withLock(`calendar:${businessId}`, fn);

// Duration-aware: a 90-minute booking at 10:00 blocks 10:30 and 11:00 too.
export async function isSlotTaken(
  businessId: string,
  date: string,
  time: string,
  durationMinutes = 30,
  ignoreAppointmentId?: string
): Promise<boolean> {
  const appts = await getAppointments(businessId);
  return appts.some(
    (a) =>
      a.id !== ignoreAppointmentId &&
      a.date === date &&
      a.status === "confirmed" &&
      intervalsOverlap(time, durationMinutes, a.time, a.durationMinutes ?? 30)
  );
}

export async function findAppointmentsByPhone(businessId: string, customerPhone: string) {
  const appts = await getAppointments(businessId);
  return appts.filter((a) => samePhone(a.customerPhone, customerPhone));
}

export const rescheduleAppointment = (id: string, date: string, time: string) =>
  edit<Appointment>("appointment", id, (a) => {
    a.date = date;
    a.time = time;
    a.reminderSentAt = undefined; // new slot ⇒ new reminder
  });

export const markAppointmentReminded = (id: string) =>
  edit<Appointment>("appointment", id, (a) => {
    a.reminderSentAt = new Date().toISOString();
  });

export const setAppointmentStatus = (id: string, status: Appointment["status"]) =>
  edit<Appointment>("appointment", id, (a) => {
    a.status = status;
  });

// Cancelling frees a slot — notify the first caller waiting for that date.
// Returns the notified waitlist entry (for SMS), or null.
export async function cancelAndPromoteWaitlist(id: string) {
  const existing = await getAppointment(id);
  if (!existing) return { appt: null, promoted: null };
  return withCalendarLock(existing.businessId, async () => {
    const alreadyCancelled = (await getAppointment(id))?.status === "cancelled";
    const appt = (await setAppointmentStatus(id, "cancelled")) ?? null;
    if (!appt || alreadyCancelled) return { appt, promoted: null };
    const next = await nextWaitingFor(appt.businessId, appt.date);
    const promoted = next ? await setWaitlistStatus(next.id, "notified") : undefined;
    return { appt, promoted: promoted ?? null };
  });
}

// ---------- Orders ----------
export const getOrders = (businessId?: string) => store().list<Order>("order", businessId);

export const addOrder = (order: Order) => store().put("order", order);

export const setOrderStatus = (id: string, status: Order["status"]) =>
  edit<Order>("order", id, (order) => {
    order.status = status;
    // Kitchen confirmed → estimate readiness; done → clear the estimate.
    if (status === "confirmed") {
      order.estimatedReadyAt = new Date(Date.now() + 20 * 60_000).toISOString();
    } else if (status === "completed" || status === "cancelled") {
      order.estimatedReadyAt = undefined;
    }
  });

// ---------- Action items ----------
export const getActionItems = (businessId?: string) =>
  store().list<ActionItem>("task", businessId);

export const addActionItem = (item: ActionItem) => store().put("task", item);

export const setActionItemDone = (id: string, done: boolean) =>
  edit<ActionItem>("task", id, (item) => {
    item.done = done;
  });

// ---------- Waitlist ----------
export const getWaitlist = (businessId?: string) =>
  store().list<WaitlistEntry>("waitlist", businessId);

export const addWaitlistEntry = (entry: WaitlistEntry) => store().put("waitlist", entry);

export const setWaitlistStatus = (id: string, status: WaitlistEntry["status"]) =>
  edit<WaitlistEntry>("waitlist", id, (entry) => {
    entry.status = status;
    if (status === "notified") entry.notifiedAt = new Date().toISOString();
  });

// The first caller waiting for this date, if any.
export async function nextWaitingFor(businessId: string, date: string) {
  return (await getWaitlist(businessId)).find(
    (w) => w.date === date && w.status === "waiting"
  );
}

// ---------- Call logs ----------
export const getCalls = (businessId?: string) => store().list<CallLog>("call", businessId);

export const getCall = (id: string) => store().get<CallLog>("call", id);

export const upsertCall = (call: CallLog) => store().put("call", call);

export const editCall = (id: string, change: (call: CallLog) => void) =>
  edit<CallLog>("call", id, change);
