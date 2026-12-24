// Knowledge-gap mining: looks at what real callers asked that AIVA couldn't
// fully answer, and drafts FAQ entries the owner can accept with one click.
// The knowledge base literally learns from missed questions.
import { getCalls } from "./db";
import { getBrain } from "./llm";
import type { Business } from "./types";

const SUGGESTION_SCHEMA = {
  type: "object" as const,
  properties: {
    suggestions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          question: {
            type: "string",
            description: "The question callers actually asked, phrased naturally",
          },
          draft_answer: {
            type: "string",
            description:
              "A best-guess answer drafted from context. Where facts are unknown, write the answer with a [FILL IN] placeholder the owner must complete.",
          },
          evidence: {
            type: "string",
            description: "One line: which caller behavior prompted this suggestion",
          },
        },
        required: ["question", "draft_answer", "evidence"],
        additionalProperties: false,
      },
      description: "0-5 FAQ entries worth adding. Empty if the KB already covers everything.",
    },
  },
  required: ["suggestions"],
  additionalProperties: false,
};

export interface FaqSuggestion {
  question: string;
  draft_answer: string;
  evidence: string;
}

export async function suggestFaqs(business: Business): Promise<FaqSuggestion[]> {
  const calls = (await getCalls(business.id)).filter(
    (c) =>
      c.summary &&
      (c.resolved === false ||
        c.intent === "question" ||
        c.outcome === "transferred")
  );
  if (calls.length === 0) return [];

  const existing = business.faqs
    .map((f) => `Q: ${f.question}`)
    .join("\n");
  const evidence = calls
    .slice(-25)
    .map((c) => `- [${c.intent ?? "?"}${c.resolved === false ? "/unresolved" : ""}] ${c.summary}`)
    .join("\n");

  const { suggestions } = await getBrain().json<{ suggestions: FaqSuggestion[] }>({
    name: "faq_suggestions",
    schema: SUGGESTION_SCHEMA,
    prompt: `${business.name} is a ${business.type} using an AI phone receptionist. Based on real calls the receptionist struggled with, suggest FAQ entries to add to its knowledge base. Never duplicate existing FAQs. Only suggest questions multiple different callers would plausibly ask.

## Existing FAQ questions
${existing || "(none)"}

## Calls with gaps
${evidence}`,
  });
  return suggestions;
}
