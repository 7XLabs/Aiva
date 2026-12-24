// Fills the store with a week of realistic activity, so the dashboard and the
// analytics have something to show without making 50 phone calls first.
//   npm run seed:demo
// Writes to the same store the app uses (DATABASE_URL, or data/store.json).
import { loadEnvConfig } from "@next/env";
import { addActionItem, addAppointment, addOrder, getBusinesses, newId, upsertCall } from "../lib/db";
import { addDays } from "../lib/recurrence";
import { checkSlot, isClosedOn, localDateString } from "../lib/slots";
import type { Business, CallLog } from "../lib/types";

loadEnvConfig(process.cwd());

const PEOPLE = ["Aarav Shah", "Maria Lopez", "John Carter", "Yuki Tanaka", "Fatima Khan", "Liam O'Brien", "Chen Wei", "Sofia Rossi", "Noah Fischer", "Amara Okafor"];
const pick = <T,>(items: T[], i: number): T => items[i % items.length];

type Scene = Pick<CallLog, "outcome" | "sentiment" | "intent" | "language"> & {
  lines: string[]; // caller first, then alternating
  summary: string;
  resolved?: boolean;
  upsell?: string;
  task?: string;
};

function booking(name: string, service: string): Scene {
  return {
    outcome: "appointment_booked", sentiment: "positive", intent: "booking", language: "en",
    lines: [
      `Hi, can I book a ${service.toLowerCase()} this week?`,
      "Of course. I have a few times open. Would morning or afternoon suit you better?",
      "Afternoon would be great.",
      `Done, ${name.split(" ")[0]}. You're booked for ${service}. Anything else?`,
      "No, that's all, thank you!",
    ],
    summary: `${name} booked ${service} and preferred the afternoon.`,
  };
}

function question(b: Business, i: number): Scene {
  const faq = pick(b.faqs, i);
  return {
    outcome: "faq_answered", sentiment: "neutral", intent: "question", language: "en",
    lines: [faq.question, faq.answer, "Good to know, thanks."],
    summary: `Asked: ${faq.question} Answered from the FAQs.`,
    upsell: i % 4 === 0 ? `Second caller this week with this question. Worth putting on the website.` : undefined,
  };
}

const spanish = (b: Business): Scene => ({
  outcome: "faq_answered", sentiment: "positive", intent: "question", language: "es",
  lines: [
    "Hola, ¿a qué hora abren mañana?",
    `¡Hola! Nuestro horario es: ${b.hours}. ¿Le gustaría reservar?`,
    "No, gracias, solo quería saberlo.",
  ],
  summary: "Asked for tomorrow's opening hours, in Spanish.",
});

const complaint = (name: string): Scene => ({
  outcome: "transferred", sentiment: "negative", intent: "complaint", language: "en", resolved: false,
  lines: [
    "I was charged twice last week and nobody has called me back.",
    "I'm sorry about that. I'm asking the team to call you back today. Is this the best number?",
    "Yes. Please make sure somebody actually calls.",
  ],
  summary: `${name} was charged twice and is still waiting for a call back.`,
  task: `Call ${name} back about the double charge.`,
});

async function main() {
  const businesses = await getBusinesses();
  const now = Date.now();
  let calls = 0;

  for (let i = 0; i < 48; i++) {
    const b = pick(businesses, i);
    const round = Math.floor(i / businesses.length);
    const name = pick(PEOPLE, i * 3);
    const phone = `+1555010${2000 + PEOPLE.indexOf(name)}`;
    const started = new Date(now - (i % 7) * 86_400_000);
    started.setHours(8 + ((i * 5) % 13), (i * 17) % 60, 0, 0);
    if (started.getTime() > now) started.setTime(started.getTime() - 86_400_000);

    const service = pick(b.services, round);
    const ordering = Boolean(b.menu) && round % 2 === 0;
    let scene: Scene;

    if (ordering) {
      const dishes = [pick(b.menu!, round), pick(b.menu!, round + 2)];
      const items = dishes.map((d, k) => ({ name: d.name, quantity: 2 - k, price: d.price }));
      const type = round % 4 ? "pickup" : "delivery";
      scene = {
        outcome: "order_taken", sentiment: "positive", intent: "order", language: "en",
        lines: [
          `Hi, two ${dishes[0].name} and one ${dishes[1].name} for ${type}, please.`,
          "Certainly. Any allergies I should note?",
          "No, none.",
          `Your order is in, ${name.split(" ")[0]}. See you soon!`,
        ],
        summary: `${name} ordered two ${dishes[0].name} and one ${dishes[1].name} for ${type}.`,
      };
      await addOrder({
        id: newId("ord"), businessId: b.id, customerName: name, customerPhone: phone,
        items, total: items.reduce((sum, it) => sum + it.price * it.quantity, 0), type,
        address: type === "delivery" ? "42 Demo Street" : undefined,
        status: started.getTime() > now - 86_400_000 ? "confirmed" : "completed",
        createdAt: started.toISOString(),
      });
    } else if (round % 5 === 4) {
      scene = complaint(name);
    } else if (round % 5 === 3) {
      scene = spanish(b);
    } else if (round % 3 === 1 && b.faqs.length) {
      scene = question(b, round);
    } else {
      scene = booking(name, service.name);
      let date = addDays(localDateString(new Date(), b), i % 6);
      while (isClosedOn(b, date)) date = addDays(date, 1);
      // The first free slot from a different hour each time.
      for (let hour = 12 + (i % 5); hour < 20; hour++) {
        const slot = await checkSlot(b, date, `${hour}:00`, service.durationMinutes);
        if (!slot.ok) continue;
        await addAppointment({
          id: newId("appt"), businessId: b.id, customerName: name, customerPhone: phone,
          serviceId: service.id, serviceName: service.name, durationMinutes: service.durationMinutes,
          date, time: slot.time, status: "confirmed", createdAt: started.toISOString(),
        });
        break;
      }
    }

    const at = (n: number) => new Date(started.getTime() + n * 14_000).toISOString();
    await upsertCall({
      id: newId("call"), businessId: b.id, callerPhone: phone,
      channel: pick<NonNullable<CallLog["channel"]>>(["phone", "phone", "web", "phone", "whatsapp"], i),
      language: scene.language, startedAt: at(0), endedAt: at(scene.lines.length), outcome: scene.outcome,
      transcript: scene.lines.map((text, n) => ({ role: n % 2 ? "aiva" : "caller", text, timestamp: at(n) })),
      summary: scene.summary, sentiment: scene.sentiment, intent: scene.intent,
      resolved: scene.resolved ?? true, upsellOpportunity: scene.upsell,
      actionItems: scene.task ? [scene.task] : [],
    });
    if (scene.task) {
      await addActionItem({
        id: newId("task"), businessId: b.id, text: scene.task, customerPhone: phone,
        done: i % 2 === 0, createdAt: at(scene.lines.length),
      });
    }
    calls++;
  }

  console.log(`Added ${calls} made-up calls with appointments, orders and tasks. Open /dashboard.`);
  if (!process.env.DATABASE_URL) console.log("To start over, stop AIVA and delete data/store.json.");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
