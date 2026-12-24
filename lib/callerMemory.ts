// Caller memory: recognizes returning customers by phone number and gives
// the agent their history, so AIVA greets them personally and books faster.
import { getAppointments, getCalls, getOrders } from "./db";
import { formatMoney } from "./money";
import { isKnownCaller, samePhone } from "./phone";
import { localDateString } from "./slots";
import type { Business } from "./types";

// Quick facts for the greeting: caller's name and last-used language.
export async function getCallerGreetingInfo(
  businessId: string,
  callerPhone: string
): Promise<{ name?: string; language?: string }> {
  if (!isKnownCaller(callerPhone))
    return {};
  const [appts, orders, calls] = await Promise.all([
    getAppointments(businessId),
    getOrders(businessId),
    getCalls(businessId),
  ]);
  const name =
    appts.find((a) => samePhone(a.customerPhone, callerPhone))?.customerName ??
    orders.find((o) => samePhone(o.customerPhone, callerPhone))?.customerName;
  const language = calls
    .filter((c) => samePhone(c.callerPhone, callerPhone) && c.endedAt)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0]?.language;
  return { name, language };
}

export async function getCallerContext(
  business: Business,
  callerPhone: string
): Promise<string | undefined> {
  if (!isKnownCaller(callerPhone))
    return undefined;

  const [appts, orders, calls] = await Promise.all([
    getAppointments(business.id),
    getOrders(business.id),
    getCalls(business.id),
  ]);

  const myAppts = appts
    .filter((a) => samePhone(a.customerPhone, callerPhone))
    .sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`));
  const myOrders = orders
    .filter((o) => samePhone(o.customerPhone, callerPhone))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const myCalls = calls
    .filter((c) => samePhone(c.callerPhone, callerPhone) && c.endedAt)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));

  if (!myAppts.length && !myOrders.length && !myCalls.length) return undefined;

  const parts: string[] = [];
  const name = myAppts[0]?.customerName ?? myOrders[0]?.customerName;
  if (name) parts.push(`Name on file: ${name}.`);

  const today = localDateString(new Date(), business);
  const upcoming = myAppts.find(
    (a) => a.status === "confirmed" && a.date >= today
  );
  if (upcoming) {
    parts.push(
      `Upcoming appointment: ${upcoming.serviceName} on ${upcoming.date} at ${upcoming.time}.`
    );
  }
  const past = myAppts.filter((a) => a.date < today || a.status === "completed");
  if (past.length) {
    parts.push(
      `Past visits: ${past.length} (last: ${past[0].serviceName} on ${past[0].date}).`
    );
  }
  const noShows = myAppts.filter((a) => a.status === "no_show").length;
  if (noShows >= 2) {
    parts.push(
      `⚠️ ${noShows} previous no-shows — politely confirm they'll definitely attend, or suggest they call to reconfirm the day before.`
    );
  }
  if (myOrders.length) {
    const last = myOrders[0];
    parts.push(
      `Last order: ${last.items
        .map((i) => `${i.quantity}x ${i.name}`)
        .join(", ")} (${formatMoney(last.total, business)}, ${last.type}).`
    );
  }
  const lastLang = myCalls[0]?.language;
  if (lastLang && lastLang !== "en") {
    parts.push(`Previously spoke: ${lastLang}.`);
  }

  return parts.join(" ");
}
