// Picks the brain from the environment. No key at all? AIVA still runs, on a
// scripted demo brain that drives the same tools.
import { createAnthropicBrain, DEFAULT_CLAUDE_MODEL } from "./anthropic";
import { createDemoBrain } from "./demo";
import { createOpenAiBrain } from "./openai";
import { BrainError, type Brain } from "./types";

export * from "./types";

const globals = globalThis as typeof globalThis & {
  __aivaBrain?: { key: string; brain: Brain };
  __aivaCustomBrain?: Brain;
};

export type Provider = Brain["provider"];

const hasClaude = () =>
  Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);

export function selectedProvider(): Provider {
  const wanted = process.env.LLM_PROVIDER?.toLowerCase();
  if (wanted === "anthropic" || wanted === "openai" || wanted === "demo") return wanted;
  if (process.env.LLM_BASE_URL || process.env.LLM_API_KEY) return "openai";
  return hasClaude() ? "anthropic" : "demo";
}

export function getBrain(): Brain {
  if (globals.__aivaCustomBrain) return globals.__aivaCustomBrain;
  const provider = selectedProvider();
  const model =
    process.env.LLM_MODEL ||
    (provider === "anthropic" ? DEFAULT_CLAUDE_MODEL : provider === "demo" ? "scripted" : "");
  if (!model) {
    throw new BrainError("auth", 'Set LLM_MODEL to the model to use, for example LLM_MODEL="llama3.3".');
  }
  const baseUrl = process.env.LLM_BASE_URL || "https://api.openai.com/v1";
  const key = [provider, model, baseUrl].join("|");
  if (globals.__aivaBrain?.key !== key) {
    globals.__aivaBrain = {
      key,
      brain:
        provider === "anthropic"
          ? createAnthropicBrain(model)
          : provider === "openai"
            ? createOpenAiBrain({ baseUrl, model, apiKey: process.env.LLM_API_KEY })
            : createDemoBrain(),
    };
  }
  return globals.__aivaBrain.brain;
}

// Bring your own brain (tests, custom integrations). Pass null to go back to
// the one the environment selects.
export function setBrain(brain: Brain | null): void {
  globals.__aivaCustomBrain = brain ?? undefined;
}
