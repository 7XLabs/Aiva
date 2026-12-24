import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { NextRequest } from "next/server";
import { POST as chat } from "../app/api/chat/route";
import { POST as endCall } from "../app/api/calls/end/route";
import { GET as calendar } from "../app/api/calendar/[businessId]/route";
import { POST as text } from "../app/api/sms/incoming/route";
import { POST as incoming } from "../app/api/voice/incoming/route";
import { POST as respond } from "../app/api/voice/respond/route";
import { POST as handoff } from "../app/api/voice/handoff/route";
import { PATCH as patchAppointment } from "../app/api/appointments/route";
import { PUT as saveBusiness } from "../app/api/businesses/[id]/route";
import { getAppointments, getBusiness, getCall, getCalls, updateBusiness } from "../lib/db";
import { listTemplates, getTemplate } from "../lib/templates";
import { InvalidBusiness, parseBusiness } from "../lib/validate";
import { weeklyHours } from "../lib/hours";
import { isValidTimezone } from "../lib/time";
import { freshWorld, nextWeekday } from "./helpers/world";

beforeEach(freshWorld);

const json = (body: object, method = "POST") =>
  new NextRequest("http://localhost/api", { method, body: JSON.stringify(body) });
const form = (path: string, fields: Record<string, string>) =>
  new NextRequest(`http://localhost${path}`, { method: "POST", body: new URLSearchParams(fields) });
const web = async (callId: string, message: string) =>
  (await chat(json({ businessId: "biz_clinic", callId, message }))).json();

test("chat remembers the conversation on the server", async () => {
  const id = "web_conversation1";
  const date = nextWeekday("Friday");
  await web(id, `Book a dental checkup on ${date} at 11:00, my name is Eva Lind, phone 5550103030`);
  const done = await web(id, "yes");
  assert.deepEqual(done.events, ["appointment_booked"]);
  assert.equal(done.trace.at(-1).tool, "book_appointment");
  const ended = await (await endCall(json({ callId: id }))).json();
  assert.match(ended.summary, /booked/i);
  assert.equal(ended.transcript, undefined);
  assert.deepEqual((await web(id, "hello?")).events, ["call_ended"]);
});

test("chat refuses other people's calls and oversized input", async () => {
  await incoming(form("/api/voice/incoming?businessId=biz_clinic", { CallSid: "CAsecret", From: "+15550101010" }));
  const status = async (body: object) => (await chat(json({ businessId: "biz_clinic", message: "hi", ...body }))).status;
  assert.equal(await status({ callId: "CAsecret" }), 400);
  assert.equal(await status({ message: "x".repeat(1001) }), 400);
  assert.equal(await status({ message: { evil: true } }), 400);
  assert.equal((await endCall(json({ callId: "CAsecret" }))).status, 404);
});

test("a phone call: greeting, booking, goodbye", async () => {
  const at = { CallSid: "CA1", From: "+15550105151", To: "+15550101001" };
  const hello = await (await incoming(form("/api/voice/incoming", at))).text();
  assert.match(hello, /Thank you for calling Sunrise Family Clinic/);
  const say = async (SpeechResult: string) =>
    (await respond(form("/api/voice/respond?businessId=biz_clinic", { ...at, SpeechResult }))).text();
  await say(`Book a vaccination on ${nextWeekday("Monday")} at 10:00, my name is Raj Rao`);
  assert.match(await say("yes"), /You&#39;re all set|You're all set/);
  assert.match(await say("thanks, bye"), /<Hangup\/>/);
  assert.equal((await getAppointments("biz_clinic"))[0].customerPhone, "+15550105151");
});

test("silence doesn't keep an abandoned line open forever", async () => {
  let url = "/api/voice/respond?businessId=biz_clinic";
  for (let i = 0; i < 5; i++) {
    const xml = await (await respond(form(url, { CallSid: "CAquiet", From: "+15550106161" }))).text();
    if (xml.includes("<Hangup/>")) return assert.equal(i, 2);
    url = /action="([^"]+)"/.exec(xml)![1].replace(/&amp;/g, "&");
  }
  assert.fail("never hung up");
});

test("a transfer never dials the line AIVA itself answers", async () => {
  const clinic = (await getBusiness("biz_clinic"))!;
  const ask = async (CallSid: string) =>
    (await respond(form("/api/voice/respond?businessId=biz_clinic", { CallSid, From: "+15550107171", To: clinic.phone, SpeechResult: "I want to talk to a human" }))).text();
  assert.match(await ask("CAt1"), /<Dial>/);
  await updateBusiness({ ...clinic, staffPhone: undefined });
  const xml = await ask("CAt2");
  assert.doesNotMatch(xml, /<Dial>/);
  assert.match(xml, /call you back/);
});

test("when realtime voice breaks, the call goes on turn by turn", async () => {
  const xml = await (await handoff(form("/api/voice/handoff?businessId=biz_clinic", { CallSid: "CAh", From: "+15550108181", SessionStatus: "failed" }))).text();
  assert.match(xml, /<Gather/);
});

test("customers can book by WhatsApp and cancel by keyword", async () => {
  const send = async (Body: string) =>
    (await text(form("/api/sms/incoming?businessId=biz_clinic", { From: "whatsapp:+15550109191", To: "whatsapp:+15550101001", Body }))).text();
  await send(`Book a dental checkup on ${nextWeekday("Friday")} at 12:00, my name is Lia Fox`);
  assert.match(await send("yes"), /all set/);
  const [call] = await getCalls("biz_clinic");
  assert.equal(call.channel, "whatsapp");
  assert.equal(call.transcript.length, 4);
  assert.match(await send("CANCEL"), /is cancelled/);
  assert.equal((await getAppointments("biz_clinic"))[0].status, "cancelled");
  assert.doesNotMatch(await send("STOP"), /Message/);
});

test("staff can't double-book, but may work after hours", async () => {
  const date = nextWeekday("Friday");
  for (const [i, time] of ["10:00", "12:00"].entries()) {
    const id = `web_staffbooking${i}`;
    await web(id, `Book a dental checkup on ${date} at ${time}, my name is Tom Hay, phone 555010404${i}`);
    await web(id, "yes");
  }
  const [a] = await getAppointments("biz_clinic");
  const move = async (time: string) => (await patchAppointment(json({ id: a.id, date, time }, "PATCH"))).status;
  assert.equal(await move("12:15"), 409);
  assert.equal(await move("25:00"), 409);
  assert.equal(await move("20:00"), 200);
});

test("the calendar feed needs its key and lists bookings in UTC", async () => {
  await updateBusiness({ ...(await getBusiness("biz_clinic"))!, timezone: "Asia/Kolkata" });
  await web("web_calendartest", `Book a dental checkup on ${nextWeekday("Friday")} at 12:00, my name is Ben Orr, phone 5550105050`);
  await web("web_calendartest", "yes");
  const params = { params: Promise.resolve({ businessId: "biz_clinic" }) };
  const feed = (q = "") => calendar(new NextRequest(`http://localhost/api/calendar/biz_clinic${q}`), params);
  const body = await (await feed()).text();
  assert.match(body, /DTSTART:\d{8}T063000Z/);
  assert.match(body, /Ben Orr/);
  process.env.DASHBOARD_TOKEN = "tok";
  try {
    assert.equal((await feed("?key=wrong")).status, 401);
    const { sign } = await import("../lib/auth");
    assert.equal((await feed(`?key=${sign("calendar", "biz_clinic")}`)).status, 200);
  } finally {
    delete process.env.DASHBOARD_TOKEN;
  }
});

test("business edits are validated, and unknown fields dropped", async () => {
  const put = (body: object) => saveBusiness(json(body, "PUT"), { params: Promise.resolve({ id: "biz_clinic" }) });
  assert.equal((await put({ timezone: "Mars/Base" })).status, 400);
  assert.equal((await put({ services: [{ name: "X", durationMinutes: 0 }] })).status, 400);
  const saved = await (await put({ timezone: "Europe/Berlin", id: "biz_other", admin: true })).json();
  assert.equal(saved.id, "biz_clinic");
  assert.equal(saved.admin, undefined);
  assert.equal(saved.services.length, 4);
});

test("every template is a complete, bookable business", () => {
  assert.ok(listTemplates().length >= 8);
  for (const { id } of listTemplates()) {
    const b = parseBusiness(getTemplate(id), id);
    assert.ok(b.services.length >= 3 && b.faqs.length >= 4, id);
    assert.ok(b.timezone && isValidTimezone(b.timezone), id);
    assert.ok(weeklyHours(b.hours).some((day) => day.length), `${id}: ${b.hours}`);
  }
  assert.throws(() => parseBusiness({ name: "", type: "clinic" }, "x"), InvalidBusiness);
});
