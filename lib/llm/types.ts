// The seam between AIVA and whichever model answers the phone. A "brain"
// keeps its own native message history, so provider quirks never leak out.
import type { ToolDefinition } from "../agent/definitions";
import type { Business } from "../types";

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface ToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
}

export interface ToolResult {
  id: string;
  content: string;
  isError?: boolean;
}

export interface BrainStep {
  text: string;
  toolCalls: ToolCall[];
  refused?: boolean;
}

export interface StepOptions {
  onText?: (delta: string) => void; // stream words as they are generated
  signal?: AbortSignal; // the caller interrupted
}

export interface SessionInput {
  // Split so the big, stable part can be cached between turns.
  system: { stable: string; volatile: string };
  history: ChatTurn[];
  message: string;
  tools: ToolDefinition[];
  // Structured copies of what the prompt says, for the scripted demo brain.
  business: Business;
  language?: string;
  callerPhone?: string;
}

export interface BrainSession {
  // First call: no results. After tool calls: one result per call.
  step(results: ToolResult[], opts?: StepOptions): Promise<BrainStep>;
}

export interface JsonRequest {
  prompt: string;
  name: string;
  schema: Record<string, unknown>;
  maxTokens?: number;
}

export interface Brain {
  readonly provider: "anthropic" | "openai" | "demo";
  readonly model: string;
  start(input: SessionInput): BrainSession;
  json<T>(request: JsonRequest): Promise<T>;
}

export class BrainError extends Error {
  constructor(
    readonly kind: "auth" | "unavailable" | "bad_output" | "needs_key",
    message: string,
    options?: ErrorOptions
  ) {
    super(message, options);
    this.name = "BrainError";
  }
}
