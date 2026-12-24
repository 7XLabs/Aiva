// The demo brain: no API key, no network, no cost. It is a small scripted
// receptionist — not an AI — but it drives the very same tools, so bookings,
// orders and cancellations are real and show up in the dashboard. That makes
// AIVA usable seconds after cloning, and gives the tests a caller that always
// behaves the same.
import { formatMoney } from "../money";
import { isKnownCaller } from "../phone";
import { toMinutes } from "../overlap";
import { isClosedOn } from "../slots";
import { businessNow } from "../time";
import type { Business, MenuItem, Service } from "../types";
import {
  BrainError,
  type Brain,
  type BrainStep,
  type SessionInput,
  type StepOptions,
  type ToolCall,
  type ToolResult,
} from "./types";
import {
  contentTokens,
  detectLanguage,
  matchItems,
  matchOne,
  parseDate,
  parseName,
  parsePhone,
  partOfDay,
  parseTime,
  similar,
  spokenDate,
  spokenTime,
  tokens,
} from "./understand";

// A conversation plan yields tool calls and finally returns what to say.
type Call = Omit<ToolCall, "id">;
type Plan = Generator<Call, string, ToolResult>;

const YES = /^\W*(yes|yeah|yep|yup|sure|correct|right|perfect|great|ok|okay|please do|go ahead|confirm|that'?s (right|correct|it|fine)|sounds good|do it)\b/i;
const NO = /^\W*(no|nope|not quite|wait|actually)\b/i;
const BYE = /^\W*((ok(ay)?|great|no|thanks|thank you|that'?s (all|it))[\s,.!]*)*(good\s?bye|bye|that'?s (all|it)|have a (good|nice|great) (day|one|evening))\b/i;

// Phrases the brain uses to recognise its own questions one turn later.
const ASK = {
  book: "Shall I book it?",
  order: "Shall I place the order?",
  cancel: "Shall I cancel it?",
  name: "What name should I put it under?",
  phone: "And the best phone number to reach you?",
  bookedPhone: "Which phone number is the booking under?",
  bookedName: "And the name on it?",
  type: "Is that for pickup or delivery?",
  address: "What's the delivery address?",
  when: "What day and time would you like instead?",
};

type Flow = "book" | "order" | "cancel" | "reschedule" | "lookup" | "callback";

function flowOf(text: string, business: Business): Flow | undefined {
  const t = text.toLowerCase();
  const existing = /\b(my|an?|the|existing)\s+(\w+\s+)?(appointment|booking|reservation|visit)\b/.test(t);
  if (/\bcancel/.test(t)) return "cancel";
  if (/\bre-?schedul|\b(move|change|shift|push)\b.*\b(appointment|booking|reservation|it)\b/.test(t)) return "reschedule";
  if (existing && /\b(when|what time|check|look ?up|find)\b/.test(t) && !/\bbook\b/.test(t)) return "lookup";
  if (/\bcall (me )?back|callback|refill|prescription|complain|refund|lost\b/.test(t)) return "callback";
  if (business.menu && (/\b(order|takeaway|take out|takeout)\b/.test(t) || matchItems(t, business.menu).length)) {
    if (!/\b(do you have|is the|are the|how much|price|what'?s in)\b/.test(t)) return "order";
  }
  if (/\b(book|appointment|reserv|schedule|table for|slot|free on|openings?|come in|get a|fit me in|(times?|days?|anything) .*\bavailab)/.test(t)) return "book";
  if (matchOne(t, business.services) && /\b(like|want|need|have|for|on|at|tomorrow|today)\b/.test(t) && !/\bhow much|price|cost\b/.test(t)) return "book";
  return undefined;
}

// The caller asked one of the FAQs, more or less word for word.
function askedFaq(text: string, business: Business): string | undefined {
  const said = tokens(text);
  return business.faqs.find((f) => {
    const q = tokens(f.question);
    return q.length > 2 && q.every((w) => said.some((s) => similar(s, w)));
  })?.answer;
}

const list = (parts: string[], word = "or") =>
  parts.length < 2 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} ${word} ${parts.at(-1)}`;

const freeSlots = (r: ToolResult) =>
  r.content.startsWith("Free slots") ? (r.content.match(/\b\d{2}:\d{2}\b/g) ?? []) : [];

const reference = (r: ToolResult) => /\b(?:appt|ord)_\w+/.exec(r.content)?.[0] ?? "";

const offer = (business: Business) =>
  `We offer ${list(business.services.map((s) => s.name), "and")}. Would you like to book one?`;

// A morning, a midday and a late option beat three slots in a row.
const spread = (slots: string[]) =>
  slots.length <= 3 ? slots : [slots[0], slots[slots.length >> 1], slots.at(-1)!];

function answerQuestion(text: string, business: Business): string | undefined {
  const t = text.toLowerCase();
  const said = contentTokens(t);

  const faq = business.faqs
    .map((f) => ({
      f,
      score: contentTokens(f.question).filter((q) => said.some((s) => similar(s, q))).length,
    }))
    .sort((a, b) => b.score - a.score)[0];

  if (/\b(how much|price|prices|cost|rates?|charge)\b/.test(t)) {
    const service = matchOne(t, business.services);
    if (service) return `${service.name} is ${service.price ? formatMoney(service.price, business) : "free of charge"} and takes about ${service.durationMinutes} minutes. Would you like to book it?`;
    const dish = business.menu && matchItems(t, business.menu)[0]?.item;
    if (dish) return `The ${dish.name} is ${formatMoney(dish.price, business)}. Would you like to order one?`;
  }
  if (/\bwhat\b.*\b(services?|offer|treatments?|do you do)\b/.test(t)) return offer(business);
  if (faq?.score >= 1) return faq.f.answer;
  if (/\b(hours|open|close|closing|opening)\b/.test(t)) return `Our hours are ${business.hours}. Anything else I can help with?`;
  if (/\b(where|address|located|location|directions)\b/.test(t) && business.address) return `We're at ${business.address}.`;
  if (business.rooms && /\b(rooms?|stay|night|suite|king|twin)\b/.test(t)) {
    return `We have ${list(business.rooms.map((r) => `the ${r.name} at ${formatMoney(r.pricePerNight, business)} a night`), "and")}. If you tell me your dates, I can ask the front desk to call you back and reserve it.`;
  }
  if (business.menu && /\b(menu|eat|food|dish|serve|have|pizza|pasta|dessert)\b/.test(t)) {
    return `We have ${list(business.menu.filter((m) => m.available).map((m) => `${m.name} for ${formatMoney(m.price, business)}`), "and")}. What would you like?`;
  }
  if (/\b(services?|offer|treatments?|do you do)\b/.test(t)) {
    return offer(business);
  }
  if (/\byour (phone|number)\b|\bcall you\b/.test(t)) return `You can reach us at ${business.phone}.`;
  return undefined;
}

// Honest about its limits: scripted answers in seven languages would only
// pretend to be the real thing.
const FOREIGN: Record<string, (b: Business) => string> = {
  es: (b) => `¡Claro, seguimos en español! Nuestro horario es: ${b.hours}. Esta es la demo sin IA, que solo entiende reservas y pedidos en inglés. Con una clave de API converso en español con total naturalidad.`,
  fr: (b) => `Bien sûr, continuons en français ! Nos horaires : ${b.hours}. Cette démo sans IA ne comprend les réservations et commandes qu'en anglais. Avec une clé API, je converse naturellement en français.`,
  de: (b) => `Gern, wir machen auf Deutsch weiter! Unsere Öffnungszeiten: ${b.hours}. Diese Demo ohne KI versteht Buchungen und Bestellungen nur auf Englisch. Mit einem API-Schlüssel spreche ich fließend Deutsch.`,
  it: (b) => `Certo, continuiamo in italiano! I nostri orari: ${b.hours}. Questa demo senza IA capisce prenotazioni e ordini solo in inglese. Con una chiave API converso in italiano senza problemi.`,
  pt: (b) => `Claro, continuamos em português! Nosso horário: ${b.hours}. Esta demo sem IA só entende reservas e pedidos em inglês. Com uma chave de API, converso normalmente em português.`,
  hi: (b) => `ज़रूर, हिंदी में बात करते हैं! हमारा समय: ${b.hours}। यह बिना AI वाला डेमो है, जो बुकिंग और ऑर्डर केवल अंग्रेज़ी में समझता है। API key जोड़ने पर मैं हिंदी में पूरी बातचीत कर सकती हूँ।`,
  ja: (b) => `はい、日本語でご案内します。営業時間は ${b.hours} です。これはAIを使わないデモのため、ご予約とご注文は英語のみ対応しています。APIキーを設定すると、日本語で自然に会話できます。`,
};

function* converse(input: SessionInput): Plan {
  const { business, history, message } = input;
  const now = businessNow(business);
  const last = history.at(-1)?.role === "assistant" ? history.at(-1)!.content : "";

  // ---- language -----------------------------------------------------------
  const language = detectLanguage(message);
  if (language && FOREIGN[language]) {
    if (input.language !== language) yield { name: "set_language", input: { language } };
    return FOREIGN[language](business);
  }
  if (input.language && input.language !== "en" && /[a-z]{3}/i.test(message)) {
    yield { name: "set_language", input: { language: "en" } };
  }

  // ---- things that end or leave the script --------------------------------
  if (BYE.test(message)) {
    yield { name: "end_call", input: {} };
    return `Thank you for calling ${business.name}. Have a lovely day, goodbye!`;
  }
  if (/\b(human|real person|representative|manager|receptionist)\b|\b(speak|talk) (to|with) (a|an|some|the|your)/i.test(message)) {
    const r = yield { name: "transfer_to_human", input: { reason: "Caller asked for a person" } };
    return r.content.startsWith("Transfer initiated")
      ? "Of course. I'm connecting you to a member of our staff now."
      : `Of course. I've let the team know, and you can also reach us directly at ${business.phone}.`;
  }

  // ---- what has been said since the last completed job ----------------------
  const doneAt = history.findLastIndex(
    (t) => t.role === "assistant" && /\b(appt|ord)_\w+|is cancelled|passed that on|let's drop that/.test(t.content)
  );
  if (/^\W*(?:actually,? |no,? |oh,? |ok,? )*(never ?mind|forget (it|that)|leave it)\b/i.test(message)) {
    return "No problem, let's drop that. What else can I do for you?";
  }
  const recent = history.slice(doneAt + 1);
  const said = [...recent.filter((t) => t.role === "user").map((t) => t.content), message];

  const faq = askedFaq(message, business);
  const latestFlow = faq ? undefined : flowOf(message, business);
  const earlierFlow = said
    .slice(0, -1)
    .map((s) => flowOf(s, business))
    .findLast(Boolean);
  // "Do you have parking?" in the middle of a booking is a question, not an answer.
  const asksSomething = /\?\s*$|^\W*(do|does|is|are|what|where|how|when|which)\b/i.test(message);
  let flow = latestFlow;
  if (!flow && !faq) flow = earlierFlow; // "Friday", "Maria", "yes"
  // Changing an appointment stays that way while its details are filled in.
  if (latestFlow === "book" && (earlierFlow === "reschedule" || earlierFlow === "cancel")) flow = earlierFlow;
  if (latestFlow === "book" && earlierFlow === "order" && !/\btable|book|reserv/i.test(message)) flow = "order";

  if (!latestFlow && asksSomething) {
    const slotInfo = parseDate(message, now) || parseTime(message);
    const answer = faq ?? answerQuestion(message, business);
    if (answer && !(flow && slotInfo)) {
      const pending = flow && Object.values(ASK).find((q) => last.includes(q));
      return pending ? `${answer} Now, where were we? ${pending}` : answer;
    }
  }

  // ---- slots: the latest mention wins ---------------------------------------
  const offeredBefore = (i: number) => {
    const reply = recent.filter((t) => t.role === "assistant")[i - 1]?.content ?? "";
    return (reply.match(/\d{1,2}(?::\d{2})? [AP]M/g) ?? []).flatMap((s) => parseTime(s) ?? []);
  };
  const askedBefore = (i: number, question: string) =>
    (recent.filter((t) => t.role === "assistant")[i - 1]?.content ?? "").includes(question);

  let date: string | undefined;
  let time: string | undefined;
  let name: string | undefined;
  let phone: string | undefined;
  let service: Service | undefined;
  const basket = new Map<string, { item: MenuItem; quantity: number }>();
  let orderType: "pickup" | "delivery" | undefined;
  let address: string | undefined;

  said.forEach((s, i) => {
    date = parseDate(s, now) ?? date;
    time = parseTime(s, offeredBefore(i)) ?? time;
    phone = parsePhone(s) ?? phone;
    name = parseName(s, askedBefore(i, ASK.name) || askedBefore(i, ASK.bookedName)) ?? name;
    service = matchOne(s, business.services) ?? service;
    for (const found of matchItems(s, business.menu?.filter((m) => m.available) ?? [])) {
      basket.set(found.item.id, found);
    }
    if (/\b(pick ?up|collect|takeaway|take ?out)\b/i.test(s)) orderType = "pickup";
    if (/\bdeliver/i.test(s) && !/\bdo you deliver/i.test(s)) orderType = "delivery";
    if (askedBefore(i, ASK.address)) address = s.replace(/^\W*(it'?s|to)\s+/i, "").trim();
    else address = /\bdeliver(?:y|ed)?\b.*?\bto (\d+ .+?)(?:[.!]|$)/i.exec(s)?.[1] ?? address;
  });
  const knownLine = isKnownCaller(input.callerPhone);
  const contact = phone ? { customer_phone: phone } : {};
  const confirmed = (question: string) => last.includes(question) && YES.test(message);

  // ---- flows ----------------------------------------------------------------
  switch (flow) {
    case "book": {
      if (business.rooms && !service && /\b(rooms?|suite|king|twin|stay)\b/i.test(said.join(" "))) {
        return answerQuestion("rooms", business)!;
      }
      if (last.includes(ASK.book) && NO.test(message) && !parseDate(message, now) && !parseTime(message)) {
        return "No problem. What should I change: the day, the time or the service?";
      }
      if (!service && business.services.length === 1) service = business.services[0];
      if (!service) {
        return `Happy to help. What would you like to book? We offer ${list(business.services.map((s) => s.name))}.`;
      }
      if (!date) return `${service.name}, of course. What day would suit you?`;
      if (isClosedOn(business, date)) {
        return `I'm sorry, we're closed on ${spokenDate(date)}. Our hours are ${business.hours}. Which other day works for you?`;
      }
      const ask = { date, service_name: service.name };
      if (time) {
        const check = yield { name: "check_availability", input: { ...ask, time } };
        if (!check.content.endsWith("is available.")) {
          const near = { ...ask, near_time: time };
          const slots = freeSlots(yield { name: "find_free_slots", input: near });
          const around = [...slots]
            .sort((a, b) => Math.abs(toMinutes(a) - toMinutes(time!)) - Math.abs(toMinutes(b) - toMinutes(time!)))
            .slice(0, 3)
            .sort();
          return slots.length
            ? `I'm sorry, ${spokenTime(time)} on ${spokenDate(date)} isn't available. I could do ${list(around.map(spokenTime))}. Would one of those work?`
            : `I'm sorry, there's nothing left on ${spokenDate(date)}. Which other day works for you?`;
        }
      } else {
        const part = said.map(partOfDay).findLast(Boolean);
        const found = freeSlots(
          yield { name: "find_free_slots", input: part ? { ...ask, near_time: part.middle } : ask }
        );
        const fitting = part ? found.filter((t) => t >= part.from && t <= part.to) : [];
        const slots = fitting.length ? fitting : found;
        return slots.length
          ? `For ${service.name} on ${spokenDate(date)} I have ${list(spread(slots).map(spokenTime))}. Which would you like?`
          : `I'm sorry, we're fully booked on ${spokenDate(date)}. Which other day works for you?`;
      }
      if (!name) return `${spokenDate(date)} at ${spokenTime(time)} is free. ${ASK.name}`;
      if (!phone && !knownLine) return `Thanks, ${name.split(" ")[0]}. ${ASK.phone}`;
      if (!confirmed(ASK.book)) {
        return `So that's ${service.name} on ${spokenDate(date)} at ${spokenTime(time)} for ${name}${phone ? `, on ${phone}` : ""}. ${ASK.book}`;
      }
      const r = yield { name: "book_appointment", input: { ...ask, ...contact, time, customer_name: name } };
      if (r.isError) return `I'm sorry, that slot was just taken. What other time works on ${spokenDate(date)}?`;
      return `You're all set, ${name.split(" ")[0]}! ${service.name} on ${spokenDate(date)} at ${spokenTime(time)}. Your reference is ${reference(r)}. Anything else?`;
    }

    case "order": {
      // "No allergies. Yes, place it" starts with a no and means yes.
      const go = last.includes(ASK.order) &&
        (YES.test(message) || (/\b(yes|place (it|the order)|go ahead)\b/i.test(message) && !/\b(don'?t|do not|wait)\b/i.test(message)));
      if (last.includes(ASK.order) && NO.test(message) && !go && !latestFlow) return "No problem. What would you like instead?";
      const items = [...basket.values()];
      if (!items.length) return `Sure! ${answerQuestion("menu", business)}`;
      if (!orderType) return `${list(items.map((x) => `${x.quantity} ${x.item.name}`), "and")}, lovely choice. ${ASK.type}`;
      if (orderType === "delivery" && !address) return ASK.address;
      if (!name) return `Got it. ${ASK.name}`;
      if (!phone && !knownLine) return `Thanks, ${name.split(" ")[0]}. ${ASK.phone}`;
      const total = items.reduce((sum, x) => sum + x.quantity * x.item.price, 0);
      if (!go) {
        return `So that's ${list(items.map((x) => `${x.quantity} ${x.item.name}`), "and")} for ${orderType}${address && orderType === "delivery" ? ` to ${address}` : ""}, ${formatMoney(total, business)} in total, for ${name}. Any allergies I should note? If not: ${ASK.order}`;
      }
      const r = yield {
        name: "take_order",
        input: {
          items: items.map((x) => ({ name: x.item.name, quantity: x.quantity })),
          order_type: orderType,
          customer_name: name,
          ...contact,
          ...(address ? { address } : {}),
        },
      };
      if (r.isError) return `I'm sorry, I couldn't place that order. Please call us at ${business.phone}.`;
      return `Order placed! That's ${formatMoney(total, business)}, ready in about ${orderType === "delivery" ? 40 : 20} minutes. Your reference is ${reference(r)}. Anything else?`;
    }

    case "cancel":
    case "reschedule":
    case "lookup": {
      if (last.includes(ASK.cancel) && NO.test(message)) return "No problem, I'll leave it as it is. Anything else?";
      if (!phone && !knownLine) return `I can help with that. ${ASK.bookedPhone}`;
      if (!name && !knownLine) return `Thank you. ${ASK.bookedName}`;
      const found = yield {
        name: "lookup_my_appointments",
        input: { ...contact, ...(name ? { customer_name: name } : {}) },
      };
      const m = /\[id=(\w+)\] (.+?) on (\d{4}-\d{2}-\d{2}) at (\d{2}:\d{2})/.exec(found.content);
      if (!m) return "I couldn't find an upcoming appointment with those details. Would you like to book a new one?";
      const [, id, what, onDate, atTime] = m;
      const label = `${what} on ${spokenDate(onDate)} at ${spokenTime(atTime)}`;

      if (flow === "lookup") return `You have ${label}. Would you like to change anything?`;
      if (flow === "cancel") {
        if (!confirmed(ASK.cancel)) return `I found your ${label}. ${ASK.cancel}`;
        yield { name: "cancel_appointment", input: { appointment_id: id } };
        return `Done, your ${label} is cancelled. Anything else I can help with?`;
      }
      // "Move it to 3" keeps the day; "move it to Friday" keeps the time.
      if (!date && !time) return `I found your ${label}. ${ASK.when}`;
      const newDate = date ?? onDate;
      const newTime = time ?? atTime;
      const r = yield {
        name: "reschedule_appointment",
        input: { appointment_id: id, new_date: newDate, new_time: newTime },
      };
      if (r.isError) {
        const slots = freeSlots(
          yield { name: "find_free_slots", input: { date: newDate, service_name: what, near_time: newTime } }
        );
        return slots.length
          ? `${spokenTime(newTime)} on ${spokenDate(newDate)} isn't available. I could do ${list(slots.slice(0, 3).map(spokenTime))}. ${ASK.when}`
          : `We have nothing free on ${spokenDate(newDate)}. ${ASK.when}`;
      }
      return `Done! Your ${what} is now on ${spokenDate(newDate)} at ${spokenTime(newTime)}. The reference stays ${id}.`;
    }

    case "callback": {
      if (!phone && !knownLine) return `I'll pass that on to the team. ${ASK.phone}`;
      yield {
        name: "request_callback",
        input: { summary: `${name ? `${name}: ` : ""}${said.find((s) => flowOf(s, business) === "callback") ?? message}`, ...contact },
      };
      return "I've passed that on to our staff, and someone will call you back soon. Anything else?";
    }
  }

  const answer = answerQuestion(message, business);
  if (answer) return answer;
  if (/^\W*(hi|hello|hey|good (morning|afternoon|evening))\b/i.test(message)) {
    return `Hello! This is AIVA at ${business.name}. I can ${business.menu ? "take an order, book a table" : "book, move or cancel an appointment"} or answer questions. What can I do for you?`;
  }
  if (/\b(thanks|thank you)\b/i.test(message) || NO.test(message)) return "You're welcome! Is there anything else I can help with?";
  return `I didn't catch that. I'm AIVA's scripted demo, so I only know the basics: ${
    business.menu ? "orders, table bookings" : "bookings, changes, cancellations"
  }, prices, opening hours and common questions. Add an API key to talk to the full AI.`;
}

export function createDemoBrain(): Brain {
  return {
    provider: "demo",
    model: "scripted",
    start(input) {
      const plan = converse(input);
      let calls = 0;
      return {
        async step(results: ToolResult[], opts: StepOptions = {}): Promise<BrainStep> {
          const next = calls === 0 ? plan.next() : plan.next(results[0]);
          if (next.done) {
            opts.onText?.(next.value);
            return { text: next.value, toolCalls: [] };
          }
          return { text: "", toolCalls: [{ id: `demo_${++calls}`, ...next.value }] };
        },
      };
    },
    async json() {
      throw new BrainError(
        "needs_key",
        "This feature needs an AI model. Add ANTHROPIC_API_KEY (or LLM_BASE_URL and LLM_MODEL) and restart AIVA."
      );
    },
  };
}
