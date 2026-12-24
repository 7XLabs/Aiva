import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { getAppointments, getBusiness, getOrders, updateBusiness } from "../lib/db";
import { openConversation, takeTurn } from "../lib/conversation";
import { getCall } from "../lib/db";
import type { AgentTurnResult } from "../lib/agent";
import { freshWorld, nextWeekday } from "./helpers/world";

beforeEach(freshWorld);

let n = 0;
async function talk(businessId: string, lines: string[], phone?: string) {
  const business = (await getBusiness(businessId))!;
  const id = phone ? `CA${++n}` : `web_test${String(++n).padStart(8, "0")}`;
  const results: AgentTurnResult[] = [];
  for (const line of lines) {
    const call = await openConversation({ id, business, channel: phone ? "phone" : "web", callerPhone: phone });
    results.push(await takeTurn(business, call, line));
  }
  return { results, last: results.at(-1)!, call: (await getCall(id))! };
}

// Orders need an open kitchen, whatever time the tests run.
async function openAllDay(id: string) {
  await updateBusiness({ ...(await getBusiness(id))!, hours: "Daily 0:00-24:00" });
}

test("books step by step, asking only for what is missing", async () => {
  const date = nextWeekday("Friday");
  const { results, last, call } = await talk("biz_clinic", [
    "I'd like to book a dental checkup",
    date,
    "11am",
    "Maria Lopez",
    "555 010 7788",
    "yes please",
  ]);
  assert.match(results[0].reply, /what day/i);
  assert.match(results[1].reply, /9 AM/);
  assert.match(results[2].reply, /name/i);
  assert.match(results[3].reply, /phone number/i);
  assert.match(results[4].reply, /Shall I book it/);
  assert.deepEqual(last.events, ["appointment_booked"]);
  const [appt] = await getAppointments("biz_clinic");
  assert.equal(appt.customerName, "Maria Lopez");
  assert.equal(appt.customerPhone, "+15550107788");
  assert.equal(`${appt.date} ${appt.time} ${appt.serviceName}`, `${date} 11:00 Dental Checkup`);
  assert.equal(call.outcome, "appointment_booked");
  assert.match(call.actions![0], /Reference/);
});

test("takes everything in one sentence and still confirms first", async () => {
  const date = nextWeekday("Wednesday");
  const { results } = await talk("biz_clinic", [
    `Book a vaccination on ${date} at 14:30, my name is Sam Lee, phone 555-010-3344`,
    "yes",
  ]);
  assert.equal(results[0].events.length, 0);
  assert.match(results[0].reply, /Vaccination .* 2:30 PM for Sam Lee/);
  assert.deepEqual(results[1].events, ["appointment_booked"]);
});

test("offers real alternatives when the time is taken", async () => {
  const date = nextWeekday("Thursday");
  const book = `Book a general consultation on ${date} at 10:00, my name is Ann Bell, phone 5550101111`;
  await talk("biz_clinic", [book, "yes"]);
  const { last } = await talk("biz_clinic", [book.replace("Ann Bell", "Bob Cole")]);
  assert.match(last.reply, /isn't available/);
  assert.equal((await getAppointments("biz_clinic")).length, 1);
});

test("a change of mind about the time wins", async () => {
  const date = nextWeekday("Friday");
  const { last } = await talk("biz_clinic", [
    `Book a dental checkup on ${date} at 11am, my name is Ida Moss, phone 5550102222`,
    "actually make it 3pm",
  ]);
  assert.match(last.reply, /3 PM for Ida Moss/);
});

test("moves and cancels a caller's own booking", async () => {
  const phone = "+15550104321";
  const date = nextWeekday("Monday");
  await talk("biz_clinic", [`Book a dental checkup on ${date} at 11:00, my name is Lee Park`, "yes"], phone);
  const moved = await talk("biz_clinic", ["I need to reschedule my appointment", "make it 3pm"], phone);
  assert.ok(moved.last.events.includes("appointment_rescheduled"), moved.last.reply);
  assert.equal((await getAppointments("biz_clinic"))[0].time, "15:00");
  const gone = await talk("biz_clinic", ["please cancel my appointment", "yes"], phone);
  assert.ok(gone.last.events.includes("appointment_cancelled"), gone.last.reply);
  assert.equal((await getAppointments("biz_clinic"))[0].status, "cancelled");
});

test("a stranger who only knows the phone number learns nothing", async () => {
  const date = nextWeekday("Monday");
  await talk("biz_clinic", [`Book a dental checkup on ${date} at 11:00, my name is Lee Park, phone 5550104321`, "yes"]);
  const { last } = await talk("biz_clinic", ["When is my appointment?", "555 010 4321", "Mallory Stone"]);
  assert.match(last.reply, /couldn't find/);
  const own = await talk("biz_clinic", ["When is my appointment?", "555 010 4321", "Lee Park"]);
  assert.match(own.last.reply, /Dental Checkup/);
});

test("takes an order with quantities, delivery and the right total", async () => {
  await openAllDay("biz_restaurant");
  const { results, last } = await talk("biz_restaurant", [
    "I'd like to order two margherita pizzas and a tiramisu",
    "delivery please",
    "12 Oak Street",
    "Nina Rossi",
    "555 010 9090",
    "yes",
  ]);
  assert.match(results[0].reply, /2 Margherita Pizza and 1 Tiramisu/);
  assert.deepEqual(last.events, ["order_taken"], last.reply);
  const [order] = await getOrders("biz_restaurant");
  assert.equal(order.total, 36);
  assert.equal(order.address, "12 Oak Street");
});

test("answers questions, also in the middle of a booking", async () => {
  const { results } = await talk("biz_clinic", [
    "Do you accept insurance?",
    "How much is a dental checkup?",
    "Book a dental checkup",
    "Is parking available?",
  ]);
  assert.match(results[0].reply, /BlueCross/);
  assert.match(results[1].reply, /\$60/);
  assert.match(results[3].reply, /parking/);
});

test("every quick prompt on the demo page gets a sensible answer", async () => {
  const { QUICK_PROMPTS } = await import("../lib/quickPrompts");
  await openAllDay("biz_restaurant");
  for (const [type, prompts] of Object.entries(QUICK_PROMPTS)) {
    if (type === "general") continue;
    for (const prompt of prompts) {
      const { last } = await talk(`biz_${type}`, [prompt]);
      assert.doesNotMatch(last.reply, /didn't catch|trouble|went wrong/, `${prompt} → ${last.reply}`);
    }
  }
});

test("switches language, says goodbye, and hands over", async () => {
  const es = await talk("biz_restaurant", ["Hola, ¿tienen opciones veganas?"]);
  assert.equal(es.last.language, "es");
  assert.match(es.last.reply, /español/);
  const bye = await talk("biz_clinic", ["What are your hours?", "Thanks, bye!"]);
  assert.deepEqual(bye.last.events, ["call_ended"]);
  const human = await talk("biz_clinic", ["Can I speak to a human?"], "+15550105555");
  assert.deepEqual(human.last.events, ["transfer_requested"]);
});

test("offers times in the part of the day the caller asked for", async () => {
  const date = nextWeekday("Friday");
  const { last } = await talk("biz_clinic", [`I need a dental checkup on ${date}, in the afternoon`]);
  assert.match(last.reply, /\d PM/);
  assert.doesNotMatch(last.reply, /AM/);
  const morning = await talk("biz_clinic", [`A vaccination on ${date} in the morning please`]);
  assert.doesNotMatch(morning.last.reply, /PM/);
});

test("takes a whole order said in one breath, and does not mistake allergies for a name", async () => {
  await openAllDay("biz_restaurant");
  const { last } = await talk("biz_restaurant", [
    "I'd like to order two margherita pizzas and a tiramisu for pickup. Olga Order, 555 010 0004.",
    "No allergies. Yes, place the order.",
  ]);
  assert.deepEqual(last.events, ["order_taken"]);
  const [order] = await getOrders("biz_restaurant");
  assert.equal(order.customerName, "Olga Order");
  assert.equal(order.total, 36);
});
