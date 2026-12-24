import { BrainError, getBrain, type ChatTurn } from "../llm";
import type { Business, Channel } from "../types";
import { buildPromptParts } from "./prompt";
import { agentTools, executeTool, type AgentEvent } from "./tools";

export type { ChatTurn } from "../llm";
export type { AgentEvent } from "./tools";

// Live calls can't wait forever: cap the tool loop and the history window.
const MAX_TOOL_ITERATIONS = 6;
const MAX_HISTORY_TURNS = 24;

// One tool the agent used this turn — what the demo shows "under the hood".
export interface ToolTrace {
  tool: string;
  input: Record<string, unknown>;
  result: string;
  ok: boolean;
}

export interface AgentTurnResult {
  reply: string;
  events: AgentEvent[];
  trace: ToolTrace[];
  language?: string; // set when the agent switched conversation language
  interrupted?: boolean; // opts.signal fired; reply holds what was written so far
}

export interface AgentTurnOptions {
  language?: string;
  callerContext?: string;
  callerPhone?: string; // only a number the carrier vouches for
  channel?: Channel;
  actions?: string[]; // results of earlier tool calls in this conversation
  onText?: (delta: string) => void; // stream the reply as it is written
  onLanguage?: (code: string) => void; // fires before the first word in it
  signal?: AbortSignal; // stop: the caller started talking
}

const TROUBLE =
  "I'm sorry, I'm having a little trouble right now. Let me connect you to a staff member.";

// Runs one conversational turn: caller says something, AIVA replies.
// Handles the tool-use loop (check availability → book → confirm, etc).
export async function runAgentTurn(
  business: Business,
  history: ChatTurn[],
  userMessage: string,
  opts: AgentTurnOptions = {}
): Promise<AgentTurnResult> {
  const channel = opts.channel ?? "phone";
  const events: AgentEvent[] = [];
  const trace: ToolTrace[] = [];
  let streamed = "";
  const say = (delta: string) => {
    streamed += delta;
    opts.onText?.(delta);
  };
  let language: string | undefined;

  const finish = (reply: string): AgentTurnResult => ({ reply, events, trace, language });
  // For lines the model didn't write: they follow whatever was said already.
  const add = (line: string): AgentTurnResult => {
    say(streamed ? ` ${line}` : line);
    return finish(streamed.trim());
  };
  const giveUp = (): AgentTurnResult => {
    events.push("transfer_requested");
    return add(TROUBLE);
  };

  // Sliding window: very long calls keep only recent turns, starting on a
  // caller turn so roles keep alternating.
  let recent = history.slice(-MAX_HISTORY_TURNS);
  while (recent.length && recent[0].role !== "user") recent = recent.slice(1);

  try {
    const session = getBrain().start({
      system: buildPromptParts(business, {
        language: opts.language,
        callerContext: opts.callerContext,
        callerPhone: opts.callerPhone,
        actions: opts.actions,
        channel,
      }),
      history: recent,
      message: userMessage,
      tools: agentTools,
      business,
      language: opts.language,
      callerPhone: opts.callerPhone,
    });

    const stream = { onText: say, signal: opts.signal };
    let step = await session.step([], stream);
    for (let i = 0; step.toolCalls.length; i++) {
      if (i === MAX_TOOL_ITERATIONS) return giveUp();
      const results = [];
      for (const call of step.toolCalls) {
        const outcome = await executeTool(business, call.name, call.input, {
          language: language ?? opts.language,
          callerPhone: opts.callerPhone,
          channel,
        });
        if (outcome.event) events.push(outcome.event);
        if (outcome.language) {
          language = outcome.language;
          opts.onLanguage?.(outcome.language);
        }
        trace.push({
          tool: call.name,
          input: call.input,
          result: outcome.result,
          ok: !outcome.isError,
        });
        results.push({ id: call.id, content: outcome.result, isError: outcome.isError });
      }
      if (step.text) say(" "); // "Let me check…" and the answer are two sentences
      opts.signal?.throwIfAborted();
      step = await session.step(results, stream);
    }

    if (step.refused) {
      return add("I'm sorry, I can't help with that. Is there anything else I can do for you?");
    }
    if (streamed.trim()) return finish(streamed.trim());
    return add(events.includes("call_ended") ? "Goodbye!" : "I'm sorry, could you repeat that?");
  } catch (err) {
    if (opts.signal?.aborted) return { ...finish(streamed.trim()), interrupted: true };
    // A wrong key or an outage is explained by its message; bugs need the stack.
    console.error("agent turn failed:", err instanceof BrainError ? err.message : err);
    // Developers need to know what's wrong with their setup; a customer on
    // the phone just needs a person.
    if (err instanceof BrainError && err.kind === "auth" && channel === "web") {
      return finish(`Configuration issue: ${err.message}`);
    }
    return giveUp();
  }
}
