import Anthropic from "@anthropic-ai/sdk";
import {
  BrainError,
  type Brain,
  type BrainStep,
  type JsonRequest,
  type SessionInput,
  type StepOptions,
  type ToolResult,
} from "./types";

export const DEFAULT_CLAUDE_MODEL = "claude-opus-5-6";

type Effort = "low" | "medium" | "high";

// A clinic line can trip a safety classifier with an innocent question. These
// models can hand a declined request to another Claude model in the same call.
const HAS_FALLBACK = /^claude-(opus-5|sonnet-5-[56]|fable-5)/;
const NO_EFFORT = /haiku-4-5|sonnet-4-5/;

function toBrainError(err: unknown): unknown {
  if (err instanceof Anthropic.APIUserAbortError) return err;
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    return new BrainError("auth", "The Anthropic API key was rejected. Check ANTHROPIC_API_KEY.", { cause: err });
  }
  // The SDK has already retried rate limits and server errors by now.
  if (err instanceof Anthropic.APIError) {
    return new BrainError("unavailable", `Claude request failed: ${err.message}`, { cause: err });
  }
  return err;
}

export function createAnthropicBrain(model: string, client = new Anthropic()): Brain {
  const effort = (level: Effort) => (NO_EFFORT.test(model) ? {} : { effort: level });
  const fallback = HAS_FALLBACK.test(model)
    ? { betas: ["server-side-fallback-2026-07-01" as const], fallbacks: "default" as const }
    : {};

  return {
    provider: "anthropic",
    model,

    start(input: SessionInput) {
      const messages: Anthropic.Beta.BetaMessageParam[] = [
        ...input.history,
        { role: "user", content: input.message },
      ];
      // Fixed for the whole turn: Claude's thinking blocks are only valid in
      // front of the exact prompt that produced them.
      const system: Anthropic.Beta.BetaTextBlockParam[] = [
        { type: "text", text: input.system.stable, cache_control: { type: "ephemeral" } },
        { type: "text", text: input.system.volatile },
      ];
      const tools: Anthropic.Beta.BetaTool[] = input.tools.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: t.parameters,
      }));

      return {
        async step(results: ToolResult[], opts: StepOptions = {}): Promise<BrainStep> {
          if (results.length) {
            messages.push({
              role: "user",
              content: results.map((r) => ({
                type: "tool_result" as const,
                tool_use_id: r.id,
                content: r.content,
                is_error: r.isError,
              })),
            });
          }
          try {
            const stream = client.beta.messages.stream(
              {
                model,
                max_tokens: 4096,
                output_config: effort("low"), // a caller is waiting on the line
                system,
                tools,
                messages,
                ...fallback,
              },
              { signal: opts.signal }
            );
            if (opts.onText) stream.on("text", opts.onText);
            const reply = await stream.finalMessage();
            messages.push({
              role: "assistant",
              content: reply.content as Anthropic.Beta.BetaContentBlockParam[],
            });
            return {
              text: reply.content
                .flatMap((b) => (b.type === "text" ? [b.text] : []))
                .join(" ")
                .trim(),
              toolCalls:
                reply.stop_reason === "tool_use"
                  ? reply.content.flatMap((b) =>
                      b.type === "tool_use"
                        ? [{ id: b.id, name: b.name, input: b.input as Record<string, unknown> }]
                        : []
                    )
                  : [],
              refused: reply.stop_reason === "refusal",
            };
          } catch (err) {
            throw toBrainError(err);
          }
        },
      };
    },

    async json<T>({ prompt, schema, maxTokens = 8000 }: JsonRequest): Promise<T> {
      let reply: Anthropic.Beta.BetaMessage;
      try {
        reply = await client.beta.messages.create({
          model,
          max_tokens: maxTokens,
          output_config: { ...effort("medium"), format: { type: "json_schema", schema } },
          messages: [{ role: "user", content: prompt }],
          ...fallback,
        });
      } catch (err) {
        throw toBrainError(err);
      }
      const text = reply.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
      if (reply.stop_reason !== "end_turn" || !text) {
        throw new BrainError("bad_output", `Claude stopped early (${reply.stop_reason}).`);
      }
      return JSON.parse(text) as T;
    },
  };
}
