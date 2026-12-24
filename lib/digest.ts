// Cross-call intelligence: the model reasons over ALL calls, bookings and
// orders to produce an owner-level report — trends, gaps, and concrete
// revenue recommendations. This is where per-call insights compound.
import { getAppointments, getBusinesses, getCalls, getOrders } from "./db";
import { getBrain } from "./llm";
import { businessNow } from "./time";

const DIGEST_SCHEMA = {
  type: "object" as const,
  properties: {
    headline: {
      type: "string",
      description: "One punchy sentence summarizing the period",
    },
    highlights: {
      type: "array",
      items: { type: "string" },
      description: "3-5 notable facts backed by the data",
    },
    top_caller_needs: {
      type: "array",
      items: { type: "string" },
      description: "The most common things callers wanted, most frequent first",
    },
    risks: {
      type: "array",
      items: { type: "string" },
      description: "Unresolved issues, negative-sentiment patterns, churn risks. Empty if none.",
    },
    recommendations: {
      type: "array",
      items: { type: "string" },
      description: "3-5 specific, actionable steps the owner should take, each grounded in the data",
    },
  },
  required: ["headline", "highlights", "top_caller_needs", "risks", "recommendations"],
  additionalProperties: false,
};

export interface Digest {
  headline: string;
  highlights: string[];
  top_caller_needs: string[];
  risks: string[];
  recommendations: string[];
  generatedAt: string;
  callsAnalyzed: number;
}

export async function generateDigest(businessId?: string): Promise<Digest> {
  const [calls, appointments, orders, businesses] = await Promise.all([
    getCalls(businessId),
    getAppointments(businessId),
    getOrders(businessId),
    getBusinesses(),
  ]);
  const byId = new Map(businesses.map((b) => [b.id, b]));

  if (calls.length === 0) {
    return {
      headline: "No calls yet — the report will come alive after AIVA takes its first calls.",
      highlights: [],
      top_caller_needs: [],
      risks: [],
      recommendations: ["Point a phone number at AIVA or run a few demo calls to generate data."],
      generatedAt: new Date().toISOString(),
      callsAnalyzed: 0,
    };
  }

  // Compact, information-dense dataset — stats first, then recent call
  // summaries. Cheaper and more reliable than dumping raw transcripts.
  const count = (vals: (string | undefined)[]) => {
    const out: Record<string, number> = {};
    for (const v of vals) if (v) out[v] = (out[v] ?? 0) + 1;
    return out;
  };

  // Businesses can sell in different currencies; never add those together.
  const revenue: Record<string, number> = {};
  for (const o of orders) {
    const currency = byId.get(o.businessId)?.currency ?? "USD";
    revenue[currency] = Math.round(((revenue[currency] ?? 0) + o.total) * 100) / 100;
  }
  const stats = {
    total_calls: calls.length,
    outcomes: count(calls.map((c) => c.outcome)),
    sentiments: count(calls.map((c) => c.sentiment)),
    intents: count(calls.map((c) => c.intent)),
    languages: count(calls.map((c) => c.language)),
    resolved_by_ai: calls.filter((c) => c.resolved).length,
    appointments_booked: appointments.length,
    appointments_cancelled: appointments.filter((a) => a.status === "cancelled").length,
    orders_taken: orders.length,
    order_revenue_by_currency: revenue,
    calls_by_hour: count(
      calls.map((c) => `${businessNow(byId.get(c.businessId), new Date(c.startedAt)).time.slice(0, 2)}:00`)
    ),
  };

  const recentSummaries = calls
    .filter((c) => c.summary)
    .slice(-20)
    .map(
      (c) =>
        `- [${c.intent ?? "?"}/${c.sentiment ?? "?"}${c.resolved === false ? "/UNRESOLVED" : ""}] ${c.summary}${
          c.upsellOpportunity ? ` (upsell: ${c.upsellOpportunity})` : ""
        }`
    )
    .join("\n");

  const generatedAt = new Date().toISOString();
  const brain = getBrain();
  if (brain.provider === "demo") {
    return {
      headline: `${calls.length} conversations, ${stats.appointments_booked} bookings and ${stats.orders_taken} orders so far.`,
      highlights: [
        `${stats.resolved_by_ai} of ${calls.length} conversations were resolved without staff.`,
        ...Object.entries(revenue).map(([currency, sum]) => `Orders brought in ${sum} ${currency}.`),
      ],
      top_caller_needs: Object.entries(stats.intents)
        .sort((a, b) => b[1] - a[1])
        .map(([intent, n]) => `${intent}: ${n}`),
      risks: [],
      recommendations: ["Add an API key to get written analysis and recommendations here."],
      generatedAt,
      callsAnalyzed: calls.length,
    };
  }

  const parsed = await brain.json<Omit<Digest, "generatedAt" | "callsAnalyzed">>({
    name: "owner_report",
    schema: DIGEST_SCHEMA,
    prompt: `You are the analytics brain of an AI phone receptionist. Write an owner-facing business report from this call data. Be specific and numeric — cite the actual counts. Recommendations must be concrete actions, not platitudes.

## Aggregate stats
${JSON.stringify(stats, null, 2)}

## Recent analyzed calls
${recentSummaries || "(none analyzed yet)"}`,
  });
  return { ...parsed, generatedAt, callsAnalyzed: calls.length };
}
