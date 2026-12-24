"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import ToolTracePanel from "@/components/ToolTracePanel";
import Waveform from "@/components/Waveform";
import { QUICK_PROMPTS } from "@/lib/quickPrompts";
import type { BusinessType } from "@/lib/types";
import { SPEECH_LOCALES, useChat, type CallInsight } from "@/lib/useChat";

const TYPE_EMOJI: Record<BusinessType, string> = {
  clinic: "🏥", salon: "💇", restaurant: "🍕", hotel: "🏨", general: "🏢",
};

interface DemoBusiness {
  id: string;
  name: string;
  type: BusinessType;
}

const select =
  "rounded-xl border border-slate-700/80 bg-slate-900/80 px-4 py-2.5 text-sm outline-none transition focus:border-brand-500";

export default function DemoPage() {
  const [businesses, setBusinesses] = useState<DemoBusiness[]>([]);
  const [brain, setBrain] = useState<{ provider: string; model: string }>();
  const [businessId, setBusinessId] = useState("biz_clinic");
  const [input, setInput] = useState("");
  const [voice, setVoice] = useState(true);
  const [ending, setEnding] = useState(false);
  const [insight, setInsight] = useState<CallInsight | null>(null);
  const chat = useChat(businessId, { speak: voice });
  const { messages, thinking, listening, ended, quiet, setLanguage } = chat;
  const scroller = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const business = businesses.find((b) => b.id === businessId);
  const live = messages.length > 0 && !ended;

  useEffect(() => {
    fetch("/api/public/businesses")
      .then((r) => r.json())
      .then((data: { businesses: DemoBusiness[]; brain: { provider: string; model: string } }) => {
        setBusinesses(data.businesses);
        setBrain(data.brain);
        // Deep link: /demo?biz=biz_restaurant&lang=es preselects.
        const params = new URLSearchParams(window.location.search);
        const wanted = data.businesses.find((b) => b.id === params.get("biz")) ?? data.businesses[0];
        if (wanted) setBusinessId(wanted.id);
        const lang = params.get("lang");
        if (lang && SPEECH_LOCALES[lang]) setLanguage(lang);
      })
      .catch(() => {});
  }, [setLanguage]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [messages, thinking, ending, insight]);

  // Escape stops the mic and playback; "/" focuses the composer.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") quiet();
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
      if (e.key === "/" && !typing) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [quiet]);

  function startOver() {
    setInsight(null);
    chat.reset();
  }

  async function hangUp() {
    setEnding(true);
    setInsight((await chat.end()) ?? {});
    setEnding(false);
  }

  const status = thinking
    ? "AIVA is thinking…"
    : listening
      ? "Listening to you…"
      : ended
        ? "Call ended"
        : live
          ? "On the line"
          : "Ready to answer";

  return (
    <>
      <Navbar />
      <main className="container-page relative py-10">
        <div className="mb-8 text-center">
          <h1 className="font-display text-4xl font-semibold tracking-tight md:text-5xl">Talk to AIVA.</h1>
          <p className="mt-3 text-slate-400">
            Speak or type. Bookings are real and land in the{" "}
            <Link href="/dashboard" className="text-brand-400 hover:underline">dashboard</Link>.
          </p>
        </div>

        {brain?.provider === "demo" && (
          <p className="mx-auto mb-6 max-w-3xl rounded-xl border border-amber-500/30 bg-amber-500/[0.07] px-4 py-3 text-center text-sm text-amber-200">
            You&apos;re talking to the scripted demo: no API key is set. It books and orders for real,
            in English only. Add a key for Claude, OpenAI, Gemini or a local model to get the full AI.
          </p>
        )}

        <div className="mb-4 flex flex-wrap gap-3">
          <select
            aria-label="Business"
            value={businessId}
            onChange={(e) => {
              setInsight(null);
              setBusinessId(e.target.value);
            }}
            className={`${select} min-w-52 flex-1`}
          >
            {businesses.map((b) => (
              <option key={b.id} value={b.id}>
                {TYPE_EMOJI[b.type] ?? "📞"} {b.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Language you speak"
            value={chat.language}
            onChange={(e) => setLanguage(e.target.value)}
            className={select}
          >
            {Object.keys(SPEECH_LOCALES).map((code) => (
              <option key={code} value={code}>
                {code.toUpperCase()}
              </option>
            ))}
          </select>
          <button
            onClick={() => {
              if (voice) window.speechSynthesis?.cancel();
              setVoice(!voice);
            }}
            aria-pressed={voice}
            className="btn-secondary !px-4 !py-2 text-sm"
          >
            {voice ? "🔊 Voice on" : "🔇 Voice off"}
          </button>
          {ended ? (
            <button onClick={startOver} className="btn-primary !px-4 !py-2 text-sm">
              New call
            </button>
          ) : (
            <button
              onClick={hangUp}
              disabled={!live || ending}
              className="btn-secondary !px-4 !py-2 text-sm disabled:opacity-40"
            >
              ☎️ Hang up
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <div className="card-glow h-[640px]">
            <div className="flex flex-col overflow-hidden !p-0">
              <div className="flex items-center justify-between border-b border-white/5 bg-white/[0.03] px-5 py-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-brand-400 to-purple-500 text-lg">
                    {business ? TYPE_EMOJI[business.type] ?? "📞" : "📞"}
                  </div>
                  <div>
                    <div className="text-sm font-semibold">{business?.name ?? "Loading…"}</div>
                    <div className={`text-xs ${live ? "text-emerald-400" : "text-slate-500"}`}>{status}</div>
                  </div>
                </div>
                {(thinking || listening) && <Waveform />}
              </div>

              <div
                ref={scroller}
                className="flex flex-1 flex-col gap-3 overflow-y-auto p-5"
                aria-live="polite"
                aria-label="Conversation transcript"
              >
                {messages.length === 0 && business && (
                  <div className="m-auto flex w-full max-w-sm flex-col gap-2 text-center">
                    <p className="mb-2 text-sm text-slate-400">You&apos;re calling {business.name}. Try:</p>
                    {(QUICK_PROMPTS[business.type] ?? []).map((p) => (
                      <button
                        key={p}
                        onClick={() => chat.send(p)}
                        className="rounded-xl border border-slate-700/80 bg-slate-900/60 px-4 py-2.5 text-sm text-slate-300 transition hover:border-brand-500/60 hover:text-white"
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                )}
                {messages.map((m, i) => (
                  <div
                    key={i}
                    className={`animate-fade-up max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                      m.role === "user"
                        ? "self-end rounded-br-md bg-brand-600/90 text-white"
                        : "self-start rounded-bl-md bg-white/[0.06] text-slate-100"
                    }`}
                  >
                    {m.content}
                  </div>
                ))}
                {thinking && (
                  <div className="typing-dots flex gap-1 self-start rounded-2xl rounded-bl-md bg-white/[0.06] px-4 py-3">
                    <span />
                    <span />
                    <span />
                  </div>
                )}
                {ending && <p className="text-center text-xs text-slate-500">Analyzing the call…</p>}
                {insight && (
                  <div className="animate-fade-up rounded-xl border border-brand-500/40 bg-brand-500/10 p-4 text-sm leading-relaxed">
                    <p className="font-medium text-brand-200">After the call</p>
                    <p className="mt-1 text-slate-300">{insight.summary ?? "Saved to the dashboard."}</p>
                    {insight.sentiment && <p className="mt-1 text-slate-400">Sentiment: {insight.sentiment}</p>}
                    {insight.actionItems?.map((item) => (
                      <p key={item} className="mt-1 text-slate-400">To do: {item}</p>
                    ))}
                    {insight.upsellOpportunity && (
                      <p className="mt-1 text-slate-400">Idea: {insight.upsellOpportunity}</p>
                    )}
                  </div>
                )}
              </div>

              <form
                className="flex gap-3 border-t border-white/5 bg-white/[0.02] p-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void chat.send(input);
                  setInput("");
                }}
              >
                {chat.canListen && (
                  <button
                    type="button"
                    disabled={ended}
                    onClick={listening ? quiet : chat.listen}
                    aria-label={listening ? "Stop listening" : "Speak"}
                    className={`relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-xl transition-all duration-300 disabled:opacity-40 ${
                      listening ? "pulse-ring bg-red-500" : "bg-gradient-to-br from-brand-400 to-brand-600 hover:scale-105"
                    }`}
                  >
                    <span className="relative z-10">{listening ? "⏹" : "🎙️"}</span>
                  </button>
                )}
                <input
                  ref={inputRef}
                  value={input}
                  maxLength={1000}
                  disabled={ended}
                  aria-label="Your message"
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={ended ? "The call has ended" : listening ? "Listening…" : "Type a message (press / to focus)"}
                  className="min-w-0 flex-1 rounded-xl border border-slate-700/80 bg-slate-950/80 px-4 py-3 text-sm outline-none transition focus:border-brand-500"
                />
                <button type="submit" className="btn-primary !px-5" disabled={thinking || ended}>
                  Send
                </button>
              </form>
            </div>
          </div>

          <ToolTracePanel messages={messages} brain={brain} />
        </div>
      </main>
    </>
  );
}
