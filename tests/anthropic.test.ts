// The Claude brain against a fake Messages API: what we send, and how we read
// the stream that comes back.
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, beforeEach, test } from "node:test";
import Anthropic from "@anthropic-ai/sdk";
import { runAgentTurn } from "../lib/agent";
import { getAppointments, getBusiness } from "../lib/db";
import { setBrain } from "../lib/llm";
import { createAnthropicBrain } from "../lib/llm/anthropic";
import { freshWorld, nextWeekday } from "./helpers/world";

type Block =
  | { type: "thinking"; thinking: string; signature: string }
  | { type: "text"; text: string }
  | { type: "tool_use"; id: string; name: string; input: object };

let replies: ({ content: Block[]; stop: string } | { status: number })[] = [];
let requests: { headers: any; body: any }[] = [];
let server: Server;
let client: Anthropic;

const usage = { input_tokens: 10, output_tokens: 10 };
const message = (content: unknown[], stop: string | null) => ({
  id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-6",
  content, stop_reason: stop, stop_sequence: null, usage,
});

function sse(content: Block[], stop: string): string {
  const events: object[] = [{ type: "message_start", message: message([], null) }];
  content.forEach((b, index) => {
    const empty =
      b.type === "text" ? { type: "text", text: "" }
      : b.type === "thinking" ? { type: "thinking", thinking: "", signature: "" }
      : { ...b, input: {} };
    events.push({ type: "content_block_start", index, content_block: empty });
    const delta = (d: object) => events.push({ type: "content_block_delta", index, delta: d });
    if (b.type === "text") for (const w of b.text.split(/(?<= )/)) delta({ type: "text_delta", text: w });
    if (b.type === "thinking") delta({ type: "signature_delta", signature: b.signature });
    if (b.type === "tool_use") {
      const json = JSON.stringify(b.input);
      delta({ type: "input_json_delta", partial_json: json.slice(0, 9) });
      delta({ type: "input_json_delta", partial_json: json.slice(9) });
    }
    events.push({ type: "content_block_stop", index });
  });
  events.push({ type: "message_delta", delta: { stop_reason: stop, stop_sequence: null }, usage });
  events.push({ type: "message_stop" });
  return events.map((e) => `event: ${(e as { type: string }).type}\ndata: ${JSON.stringify(e)}\n\n`).join("");
}

before(async () => {
  server = createServer(async (req, res) => {
    let raw = "";
    for await (const part of req) raw += part;
    const body = JSON.parse(raw);
    requests.push({ headers: req.headers, body });
    const next = replies.shift()!;
    if ("status" in next) {
      res.writeHead(next.status, { "content-type": "application/json" });
      return void res.end(JSON.stringify({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }));
    }
    res.writeHead(200, { "content-type": body.stream ? "text/event-stream" : "application/json" });
    res.end(body.stream ? sse(next.content, next.stop) : JSON.stringify(message(next.content, next.stop)));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  client = new Anthropic({
    apiKey: "test",
    baseURL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    maxRetries: 0,
  });
});
after(() => server.close());
beforeEach(() => {
  freshWorld();
  replies = [];
  requests = [];
  setBrain(createAnthropicBrain("claude-opus-5-6", client));
});

test("books through a tool call and sends the history back untouched", async () => {
  const date = nextWeekday("Friday");
  const input = { customer_name: "Kim", customer_phone: "5550100222", service_name: "Dental Checkup", date, time: "10:00" };
  const thinking = { type: "thinking" as const, thinking: "", signature: "sig-abc" };
  replies = [
    { content: [thinking, { type: "tool_use", id: "tu_1", name: "book_appointment", input }], stop: "tool_use" },
    { content: [{ type: "text", text: "You are booked for Friday." }], stop: "end_turn" },
  ];
  const heard: string[] = [];
  const result = await runAgentTurn((await getBusiness("biz_clinic"))!, [], "Book me in", {
    onText: (t) => heard.push(t),
  });

  assert.equal(result.reply, "You are booked for Friday.");
  assert.deepEqual(result.events, ["appointment_booked"]);
  assert.ok(heard.length > 1, "text should arrive piece by piece");
  assert.equal((await getAppointments("biz_clinic")).length, 1);

  const [first, second] = requests.map((r) => r.body);
  assert.equal(first.model, "claude-opus-5-6");
  assert.equal(first.system[0].cache_control.type, "ephemeral");
  // Current models reject these.
  for (const gone of ["temperature", "top_p", "tool_choice"]) assert.ok(!(gone in first), gone);
  // Thinking blocks only stay valid when everything before them is unchanged.
  assert.deepEqual(second.system, first.system);
  assert.deepEqual(second.tools, first.tools);
  assert.deepEqual(second.messages.slice(0, 1), first.messages);
  assert.equal(second.messages[1].content[0].signature, "sig-abc");
  assert.equal(second.messages[2].content[0].tool_use_id, "tu_1");
});

test("a rejected key is reported as such", async () => {
  replies = [{ status: 401 }];
  await assert.rejects(
    createAnthropicBrain("claude-opus-5-6", client).json({ prompt: "x", name: "x", schema: {} }),
    /API key was rejected/
  );
});

test("reads structured answers", async () => {
  replies = [{ content: [{ type: "text", text: '{"ok":true}' }], stop: "end_turn" }];
  const out = await createAnthropicBrain("claude-opus-5-6", client).json<{ ok: boolean }>({
    prompt: "x",
    name: "x",
    schema: { type: "object" },
  });
  assert.deepEqual(out, { ok: true });
  assert.equal(requests[0].body.output_config.format.type, "json_schema");
});

test("an answer that was cut short is an error, not half a configuration", async () => {
  replies = [{ content: [{ type: "text", text: '{"ok":' }], stop: "max_tokens" }];
  await assert.rejects(
    createAnthropicBrain("claude-opus-5-6", client).json({ prompt: "x", name: "x", schema: {} }),
    /stopped early/
  );
});
