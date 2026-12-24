"use client";

import type { ChatMessage } from "@/lib/useChat";

const HINTS: Record<string, string> = {
  check_availability: "Looked in the calendar",
  find_free_slots: "Searched for free slots",
  book_appointment: "Booked an appointment",
  book_recurring_appointment: "Booked a series",
  take_order: "Placed an order",
  lookup_my_appointments: "Looked up a booking",
  cancel_appointment: "Cancelled a booking",
  reschedule_appointment: "Moved a booking",
  join_waitlist: "Added to the waitlist",
  request_callback: "Left a task for staff",
  set_language: "Switched language",
  transfer_to_human: "Asked for a person",
  end_call: "Ended the call",
};

// Shows the real tool calls behind every answer: what AIVA did, with which
// arguments, and what came back.
export default function ToolTracePanel({
  messages,
  brain,
}: {
  messages: ChatMessage[];
  brain?: { provider: string; model: string };
}) {
  const answers = messages
    .map((m, i) => ({ ...m, question: messages[i - 1]?.content }))
    .filter((m) => m.role === "assistant");

  return (
    <section
      aria-label="What AIVA is doing"
      className="flex h-[420px] flex-col lg:h-[640px] overflow-hidden rounded-2xl border border-slate-800/80 bg-slate-950/60"
    >
      <header className="flex items-center justify-between gap-3 border-b border-white/5 px-5 py-4">
        <h2 className="text-sm font-semibold">Under the hood</h2>
        {brain && (
          <span className="truncate rounded-full border border-slate-700 px-2.5 py-1 font-mono text-[11px] text-slate-400">
            {brain.provider === "demo" ? "scripted demo, no API key" : brain.model}
          </span>
        )}
      </header>
      <div className="flex-1 space-y-5 overflow-y-auto p-5">
        {answers.length === 0 && (
          <p className="text-sm leading-relaxed text-slate-500">
            Every tool AIVA uses shows up here as it happens: calendar checks, bookings, orders,
            language switches. These are real records, so open the dashboard next to it.
          </p>
        )}
        {answers.map((m, i) => (
          <div key={i} className="animate-fade-up">
            <div className="flex items-baseline justify-between gap-3">
              <p className="truncate text-xs text-slate-500">“{m.question}”</p>
              {m.seconds !== undefined && (
                <span className="shrink-0 font-mono text-[11px] text-slate-500">
                  {m.seconds < 0.1 ? "<0.1" : m.seconds.toFixed(1)} s
                </span>
              )}
            </div>
            {!m.trace?.length && <p className="mt-1.5 text-xs text-slate-600">Answered from what it knows.</p>}
            {m.trace?.map((t, j) => (
              <div
                key={j}
                className={`mt-2 rounded-xl border p-3 ${
                  t.ok ? "border-emerald-500/25 bg-emerald-500/[0.05]" : "border-amber-500/30 bg-amber-500/[0.06]"
                }`}
              >
                <p className={`text-xs font-medium ${t.ok ? "text-emerald-300" : "text-amber-300"}`}>
                  {HINTS[t.tool] ?? t.tool}
                </p>
                <pre className="mt-1.5 whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-slate-400">
                  {t.tool}({Object.entries(t.input).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join(", ")})
                </pre>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">→ {t.result}</p>
              </div>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
