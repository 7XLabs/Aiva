// One conversation core for every channel. Phone, web chat, SMS and WhatsApp
// all go through here, so they share memory, transcripts, outcomes and
// post-call analysis.
import {
  runAgentTurn,
  type AgentEvent,
  type AgentTurnOptions,
  type AgentTurnResult,
  type ChatTurn,
} from "./agent";
import { inBackground } from "./background";
import { getCallerContext } from "./callerMemory";
import { addActionItem, editCall, getBusiness, getBusinesses, getCall, getCalls, newId, upsertCall } from "./db";
import { analyzeCall } from "./insights";
import { isKnownCaller, normalizePhone, samePhone } from "./phone";
import type { Business, CallLog, Channel } from "./types";

// Which business was contacted: the webhook's ?businessId= wins, then the
// number that was dialled, then the only (or first) business.
export async function businessFor(
  businessId: string | null,
  dialled = ""
): Promise<Business | undefined> {
  if (businessId) return getBusiness(businessId);
  const all = await getBusinesses();
  return (isKnownCaller(dialled) && all.find((b) => samePhone(b.phone, dialled))) || all[0];
}

export async function openConversation(input: {
  id: string;
  business: Business;
  channel: Channel;
  callerPhone?: string;
  language?: string;
}): Promise<CallLog> {
  const existing = await getCall(input.id);
  if (existing) return existing;
  return upsertCall({
    id: input.id,
    businessId: input.business.id,
    callerPhone: isKnownCaller(input.callerPhone)
      ? normalizePhone(input.callerPhone)
      : input.channel === "web"
        ? "web-demo"
        : "unknown",
    language: input.language ?? "en",
    channel: input.channel,
    startedAt: new Date().toISOString(),
    outcome: "in_progress",
    transcript: [],
  });
}

export const historyOf = (call: CallLog): ChatTurn[] =>
  call.transcript.map((t) => ({
    role: t.role === "caller" ? "user" : "assistant",
    content: t.text,
  }));

function outcomeAfter(previous: CallLog["outcome"], events: AgentEvent[]): CallLog["outcome"] {
  if (events.includes("appointment_booked")) return "appointment_booked";
  if (events.includes("order_taken")) return "order_taken";
  if (events.includes("transfer_requested")) return "transferred";
  return previous === "in_progress" ? "faq_answered" : previous;
}

const MAX_ACTIONS = 12;
const CHANGES_SOMETHING = new Set([
  "book_appointment",
  "take_order",
  "cancel_appointment",
  "reschedule_appointment",
  "join_waitlist",
  "request_callback",
]);

// The caller says something, AIVA answers, and both end up in the transcript.
export async function takeTurn(
  business: Business,
  call: CallLog,
  message: string,
  opts: Pick<AgentTurnOptions, "onText" | "onLanguage" | "signal"> & {
    // When the caller cut in, the part of the reply they actually heard.
    heard?: () => string | undefined;
  } = {}
): Promise<AgentTurnResult> {
  const callerPhone = isKnownCaller(call.callerPhone) ? call.callerPhone : undefined;
  const result = await runAgentTurn(business, historyOf(call), message, {
    onText: opts.onText,
    onLanguage: opts.onLanguage,
    signal: opts.signal,
    channel: call.channel ?? "phone",
    language: call.language,
    actions: call.actions,
    callerPhone,
    callerContext: callerPhone && (await getCallerContext(business, callerPhone)),
  });
  const reply = result.interrupted ? (opts.heard?.() ?? "") : result.reply;
  const done = result.trace
    .filter((t) => t.ok && CHANGES_SOMETHING.has(t.tool))
    .map((t) => t.result);

  const timestamp = new Date().toISOString();
  await editCall(call.id, (c) => {
    if (result.language) c.language = result.language;
    c.transcript.push({ role: "caller", text: message, timestamp });
    if (reply) c.transcript.push({ role: "aiva", text: reply, timestamp });
    if (done.length) c.actions = [...(c.actions ?? []), ...done].slice(-MAX_ACTIONS);
    c.outcome = outcomeAfter(c.outcome, result.events);
  });
  return result;
}

// Marks a conversation as over. Several signals can report the same hang-up;
// only the first one gets to analyze it.
export async function endConversation(callId: string): Promise<CallLog | undefined> {
  let first = false;
  const call = await editCall(callId, (c) => {
    first = !c.endedAt;
    c.endedAt ??= new Date().toISOString();
    if (!c.transcript.length) c.outcome = "missed";
  });
  if (!call || !first) return call;
  const business = await getBusiness(call.businessId);
  return business ? analyzeCall(business, call) : call;
}

export const endInBackground = (callId: string) => inBackground(() => endConversation(callId));

// Text conversations and closed browser tabs never say goodbye. Anything
// quiet for an hour is wrapped up so it still gets its summary.
export async function endStaleConversations(limit = 25): Promise<number> {
  const cutoff = new Date(Date.now() - 60 * 60_000).toISOString();
  const stale = (await getCalls())
    .filter((c) => !c.endedAt && (c.transcript.at(-1)?.timestamp ?? c.startedAt) < cutoff)
    .slice(0, limit);
  for (const call of stale) await endConversation(call.id);
  return stale.length;
}

// The number a human answers. Dialling the line AIVA itself picks up would
// put the caller in a loop, so that doesn't count.
export function humanNumber(business: Business, dialled: string): string | undefined {
  const number = business.staffPhone || business.phone;
  return isKnownCaller(number) && !samePhone(number, dialled) ? number : undefined;
}

export const askForCallback = (business: Business, call: CallLog) =>
  addActionItem({
    id: newId("task"),
    businessId: business.id,
    callId: call.id,
    text: "Asked for a person, but no staff number is set. Please call back.",
    customerPhone: call.callerPhone,
    done: false,
    createdAt: new Date().toISOString(),
  });
