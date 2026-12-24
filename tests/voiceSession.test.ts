import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { openConversation } from "../lib/conversation";
import { getAppointments, getBusiness, getCall } from "../lib/db";
import { setBrain, type Brain } from "../lib/llm";
import { VoiceSession } from "../lib/realtime/session";
import { sign } from "../lib/auth";
import { freshWorld, nextWeekday } from "./helpers/world";

process.env.TWILIO_AUTH_TOKEN = "test-token";
beforeEach(freshWorld);

let n = 0;
async function dialIn(token?: string) {
  const callSid = `CA_live_${++n}`;
  const business = (await getBusiness("biz_clinic"))!;
  await openConversation({ id: callSid, business, channel: "phone", callerPhone: "+15550107000" });
  const sent: Record<string, any>[] = [];
  let closed = false;
  const session = new VoiceSession(
    { send: (m) => void sent.push(m), close: () => void (closed = true) },
    () => 1
  );
  const say = (m: object) => session.receive(JSON.stringify(m));
  await say({
    type: "setup",
    callSid,
    customParameters: { businessId: "biz_clinic", token: token ?? sign("voice", `${callSid}:biz_clinic`) },
  });
  const prompt = (voicePrompt: string) => say({ type: "prompt", voicePrompt, last: true });
  const spoken = () => sent.filter((m) => m.type === "text").map((m) => m.token).join("");
  return { callSid, session, sent, say, prompt, spoken, isClosed: () => closed };
}

const until = async (check: () => boolean) => {
  for (let i = 0; i < 200 && !check(); i++) await new Promise((r) => setTimeout(r, 5));
  assert.ok(check(), "timed out");
};

// A brain that writes word by word until it is stopped.
const slowBrain = (reply: string): Brain => ({
  provider: "demo",
  model: "slow",
  start: () => ({
    async step(_results, opts = {}) {
      for (const word of reply.split(/(?<= )/)) {
        await new Promise((r) => setTimeout(r, 5));
        opts.signal?.throwIfAborted();
        opts.onText?.(word);
      }
      return { text: reply, toolCalls: [] };
    },
  }),
  json: async () => ({}) as never,
});

test("a forged websocket is closed and gets no answers", async () => {
  const call = await dialIn("forged");
  assert.ok(call.isClosed());
  await call.prompt("What are your hours?");
  assert.deepEqual(call.sent, []);
});

test("books on a live call, says goodbye, then hangs up", async () => {
  const call = await dialIn();
  const date = nextWeekday("Friday");
  await call.prompt(`Book a dental checkup on ${date} at 11:00, my name is Ola Berg`);
  await call.prompt("Yes please");
  assert.equal((await getAppointments("biz_clinic"))[0].customerPhone, "+15550107000");
  assert.match(call.spoken(), /You're all set/);
  await call.prompt("Thanks, bye!");
  await until(() => call.sent.at(-1)?.type === "end");
  assert.deepEqual(JSON.parse(call.sent.at(-1)!.handoffData), { next: "ended" });
  await call.session.closed();
  const log = (await getCall(call.callSid))!;
  assert.ok(log.endedAt);
  assert.ok(log.summary);
});

test("pressing 0 hands over to a person", async () => {
  const call = await dialIn();
  await call.say({ type: "dtmf", digit: "0" });
  await until(() => call.sent.at(-1)?.type === "end");
  assert.deepEqual(JSON.parse(call.sent.at(-1)!.handoffData), { next: "transfer" });
});

test("the voice switches language before the first translated word", async () => {
  const call = await dialIn();
  await call.prompt("Hola, quiero una cita");
  const [first, second] = call.sent;
  assert.deepEqual(first, { type: "language", ttsLanguage: "es-ES", transcriptionLanguage: "es-ES" });
  assert.equal(second.type, "text");
});

test("interrupting stops the answer and records only what was heard", async () => {
  setBrain(slowBrain("We are open Monday to Saturday from nine to six, and we also have parking."));
  const call = await dialIn();
  const answering = call.prompt("Tell me everything");
  await until(() => call.sent.length >= 3);
  await call.say({ type: "interrupt", utteranceUntilInterrupt: "We are open Monday" });
  await answering;
  const words = call.sent.length;
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(call.sent.length, words, "kept talking after the interruption");
  assert.equal((await getCall(call.callSid))!.transcript.at(-1)!.text, "We are open Monday…");
});

test("interrupting speech that is already written corrects the transcript", async () => {
  const call = await dialIn();
  await call.prompt("Do you accept insurance?");
  await call.say({ type: "interrupt", utteranceUntilInterrupt: "We accept all" });
  assert.equal((await getCall(call.callSid))!.transcript.at(-1)!.text, "We accept all…");
});

test("a second sentence before the answer keeps both, in order", async () => {
  setBrain(slowBrain("Sure, one moment please."));
  const call = await dialIn();
  await Promise.all([call.prompt("I want to book"), call.prompt("for Friday")]);
  const said = (await getCall(call.callSid))!.transcript.filter((t) => t.role === "caller").map((t) => t.text);
  assert.deepEqual(said, ["I want to book", "for Friday"]);
});

test("a caller who speaks before the setup is done is still answered", async () => {
  const business = (await getBusiness("biz_clinic"))!;
  const callSid = "CA_quick";
  await openConversation({ id: callSid, business, channel: "phone", callerPhone: "+15550107001" });
  const sent: Record<string, any>[] = [];
  const session = new VoiceSession({ send: (m) => void sent.push(m), close: () => {} }, () => 1);
  const token = sign("voice", `${callSid}:biz_clinic`);
  await Promise.all([
    session.receive(JSON.stringify({ type: "setup", callSid, customParameters: { businessId: "biz_clinic", token } })),
    session.receive(JSON.stringify({ type: "prompt", voicePrompt: "Is parking available?", last: true })),
  ]);
  assert.match(sent.map((m) => m.token ?? "").join(""), /parking/i);
});
