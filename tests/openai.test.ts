// The OpenAI-compatible brain against a fake server speaking the protocol.
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, beforeEach, test } from "node:test";
import { runAgentTurn } from "../lib/agent";
import { getAppointments, getBusiness } from "../lib/db";
import { setBrain } from "../lib/llm";
import { createOpenAiBrain } from "../lib/llm/openai";
import { freshWorld, nextWeekday } from "./helpers/world";

type Reply = { status?: number; chunks?: object[]; json?: object };
let replies: Reply[] = [];
let requests: { headers: any; body: any }[] = [];
let server: Server;
let baseUrl = "";

before(async () => {
  server = createServer(async (req, res) => {
    let raw = "";
    for await (const part of req) raw += part;
    requests.push({ headers: req.headers, body: JSON.parse(raw) });
    const { status = 200, chunks, json } = replies.shift()!;
    res.writeHead(status, { "content-type": chunks ? "text/event-stream" : "application/json" });
    if (!chunks) return void res.end(JSON.stringify(json ?? { error: "nope" }));
    const text = [...chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`), "data: [DONE]\n\n"].join("");
    // Split mid-line on purpose: networks don't respect message boundaries.
    for (let i = 0; i < text.length; i += 37) res.write(text.slice(i, i + 37));
    res.end();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/`;
});
after(() => server.close());
beforeEach(() => {
  freshWorld();
  replies = [];
  requests = [];
  setBrain(createOpenAiBrain({ baseUrl, model: "llama3.3", apiKey: "k" }));
});

const delta = (d: object) => ({ choices: [{ delta: d }] });

test("streams text, runs tool calls split over chunks, and answers", async () => {
  const date = nextWeekday("Friday");
  const args = JSON.stringify({ customer_name: "Kim", customer_phone: "5550100222", service_name: "Dental Checkup", date, time: "10:00" });
  replies = [
    {
      chunks: [
        delta({ content: "One moment." }),
        delta({ tool_calls: [{ index: 0, id: "c1", function: { name: "book_appointment", arguments: "" } }] }),
        delta({ tool_calls: [{ index: 0, function: { arguments: args.slice(0, 20) } }] }),
        delta({ tool_calls: [{ index: 0, function: { arguments: args.slice(20) } }] }),
      ],
    },
    { chunks: [delta({ content: "You're " }), delta({ content: "booked." })] },
  ];
  const heard: string[] = [];
  const clinic = (await getBusiness("biz_clinic"))!;
  const result = await runAgentTurn(clinic, [], "Book me", { onText: (t) => heard.push(t) });
  assert.equal(result.reply, "One moment. You're booked.");
  assert.equal(heard.join(""), result.reply);
  assert.deepEqual(result.events, ["appointment_booked"]);
  assert.equal((await getAppointments("biz_clinic")).length, 1);
  assert.equal(requests[0].headers.authorization, "Bearer k");
  const [assistant, tool] = requests[1].body.messages.slice(-2);
  assert.equal(assistant.tool_calls[0].id, "c1");
  assert.equal(tool.tool_call_id, "c1");
});

test("retries when the server is busy", async () => {
  replies = [{ status: 429 }, { chunks: [delta({ content: "Hello!" })] }];
  const clinic = (await getBusiness("biz_clinic"))!;
  assert.equal((await runAgentTurn(clinic, [], "Hi")).reply, "Hello!");
});

test("a bad key is explained to developers and never read to callers", async () => {
  const clinic = (await getBusiness("biz_clinic"))!;
  replies = [{ status: 401 }, { status: 401 }];
  assert.match((await runAgentTurn(clinic, [], "Hi", { channel: "web" })).reply, /LLM_API_KEY/);
  const phone = await runAgentTurn(clinic, [], "Hi", { channel: "phone" });
  assert.doesNotMatch(phone.reply, /KEY/);
  assert.deepEqual(phone.events, ["transfer_requested"]);
});

test("reads JSON even when a model wraps it in a code fence", async () => {
  replies = [{ json: { choices: [{ message: { content: '```json\n{"ok":true}\n```' } }] } }];
  const brain = createOpenAiBrain({ baseUrl, model: "m" });
  assert.deepEqual(await brain.json({ prompt: "x", name: "x", schema: {} }), { ok: true });
});
