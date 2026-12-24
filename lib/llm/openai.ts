// Any server that speaks the OpenAI chat-completions format: OpenAI, Gemini,
// Groq, Mistral, OpenRouter, Together, vLLM, LM Studio — or Ollama on your
// own machine, in which case no conversation ever leaves the building.
import {
  BrainError,
  type Brain,
  type BrainStep,
  type JsonRequest,
  type SessionInput,
  type StepOptions,
  type ToolCall,
  type ToolResult,
} from "./types";

export interface OpenAiConfig {
  baseUrl: string;
  apiKey?: string;
  model: string;
}

interface Message {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[];
  tool_call_id?: string;
}

// Splits a server-sent-events body into its JSON payloads.
async function* sse(body: ReadableStream<Uint8Array>): AsyncGenerator<any> {
  const decoder = new TextDecoder();
  let buffer = "";
  for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
    buffer += decoder.decode(chunk, { stream: true });
    let end: number;
    while ((end = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, end).trim();
      buffer = buffer.slice(end + 1);
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") return;
      yield JSON.parse(data);
    }
  }
}

function parseArguments(raw: string): Record<string, unknown> {
  try {
    const value = JSON.parse(raw || "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch {
    return {}; // the tool handler will say what is missing
  }
}

export function createOpenAiBrain(config: OpenAiConfig): Brain {
  async function request(body: object, signal?: AbortSignal): Promise<Response> {
    let res: Response | undefined;
    let cause: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt) await new Promise((r) => setTimeout(r, 400 * attempt));
      try {
        res = await fetch(`${config.baseUrl.replace(/\/+$/, "")}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}),
          },
          body: JSON.stringify({ model: config.model, ...body }),
          signal: signal
            ? AbortSignal.any([signal, AbortSignal.timeout(60_000)])
            : AbortSignal.timeout(60_000),
        });
      } catch (err) {
        if (signal?.aborted) throw err;
        cause = err;
        continue;
      }
      if (res.ok) return res;
      if (res.status !== 429 && res.status < 500) break;
    }
    if (res?.status === 401 || res?.status === 403) {
      throw new BrainError("auth", "The LLM API key was rejected. Check LLM_API_KEY.");
    }
    const detail = res
      ? `HTTP ${res.status} ${(await res.text().catch(() => "")).slice(0, 300)}`
      : `can't reach ${config.baseUrl}`;
    throw new BrainError("unavailable", `LLM request failed: ${detail}`, { cause });
  }

  return {
    provider: "openai",
    model: config.model,

    start(input: SessionInput) {
      const messages: Message[] = [
        { role: "system", content: `${input.system.stable}\n\n${input.system.volatile}` },
        ...input.history,
        { role: "user", content: input.message },
      ];
      const tools = input.tools.map((t) => ({
        type: "function",
        function: { name: t.name, description: t.description, parameters: t.parameters },
      }));

      return {
        async step(results: ToolResult[], opts: StepOptions = {}): Promise<BrainStep> {
          for (const r of results) {
            messages.push({
              role: "tool",
              tool_call_id: r.id,
              content: r.isError ? `ERROR: ${r.content}` : r.content,
            });
          }
          const res = await request({ messages, tools, stream: true }, opts.signal);

          let text = "";
          const partial: { id: string; name: string; args: string }[] = [];
          for await (const event of sse(res.body!)) {
            const delta = event.choices?.[0]?.delta;
            if (delta?.content) {
              text += delta.content;
              opts.onText?.(delta.content);
            }
            for (const call of delta?.tool_calls ?? []) {
              // Some servers send whole calls without an index.
              const at = call.index ?? partial.length;
              const p = (partial[at] ??= { id: "", name: "", args: "" });
              if (call.id) p.id = call.id;
              if (call.function?.name) p.name = call.function.name;
              p.args += call.function?.arguments ?? "";
            }
          }

          const calls = partial.filter((p) => p?.name).map((p, i) => ({ ...p, id: p.id || `call_${i}` }));
          messages.push({
            role: "assistant",
            content: text || null,
            ...(calls.length
              ? {
                  tool_calls: calls.map((c) => ({
                    id: c.id,
                    type: "function" as const,
                    function: { name: c.name, arguments: c.args || "{}" },
                  })),
                }
              : {}),
          });
          const toolCalls: ToolCall[] = calls.map((c) => ({
            id: c.id,
            name: c.name,
            input: parseArguments(c.args),
          }));
          return { text: text.trim(), toolCalls };
        },
      };
    },

    async json<T>({ prompt, name, schema }: JsonRequest): Promise<T> {
      const res = await request({
        messages: [
          {
            role: "user",
            content: `${prompt}\n\nAnswer with JSON only, matching this JSON Schema:\n${JSON.stringify(schema)}`,
          },
        ],
        response_format: { type: "json_schema", json_schema: { name, schema, strict: true } },
      });
      const data = await res.json();
      const text = String(data.choices?.[0]?.message?.content ?? "");
      try {
        // Smaller local models like to wrap JSON in a code fence.
        return JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)) as T;
      } catch (err) {
        throw new BrainError("bad_output", "The model did not return valid JSON.", { cause: err });
      }
    },
  };
}
