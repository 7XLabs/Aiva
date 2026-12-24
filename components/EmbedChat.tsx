"use client";

import { useEffect, useRef, useState } from "react";
import { useChat } from "@/lib/useChat";

export default function EmbedChat({
  businessId,
  name,
  greeting,
}: {
  businessId: string;
  name: string;
  greeting: string;
}) {
  const chat = useChat(businessId);
  const [input, setInput] = useState("");
  const bottom = useRef<HTMLDivElement>(null);
  const close = () => window.parent.postMessage("aiva:close", "*");

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [chat.messages, chat.thinking]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const bubble = "max-w-[85%] whitespace-pre-line rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed";
  const theirs = `${bubble} self-start rounded-bl-md bg-white/[0.07] text-slate-100`;

  return (
    <main className="flex h-dvh flex-col bg-[#0b0d17] text-slate-100">
      <header className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <div>
          <p className="text-sm font-semibold">{name}</p>
          <p className="text-xs text-slate-400">AI assistant, here 24/7</p>
        </div>
        <button
          onClick={close}
          aria-label="Close chat"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-xl text-slate-400 hover:bg-white/10 hover:text-white"
        >
          ×
        </button>
      </header>

      <div className="flex flex-1 flex-col gap-2.5 overflow-y-auto p-4" aria-live="polite">
        <p className={theirs}>{greeting}</p>
        {chat.messages.map((m, i) => (
          <p
            key={i}
            className={
              m.role === "user"
                ? `${bubble} self-end rounded-br-md bg-brand-600 text-white`
                : theirs
            }
          >
            {m.content}
          </p>
        ))}
        {chat.thinking && (
          <div className="typing-dots flex gap-1 self-start rounded-2xl bg-white/[0.07] px-4 py-3">
            <span />
            <span />
            <span />
          </div>
        )}
        <div ref={bottom} />
      </div>

      {chat.ended ? (
        <button onClick={chat.reset} className="btn-secondary m-3">
          Start a new chat
        </button>
      ) : (
        <form
          className="flex gap-2 border-t border-white/10 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void chat.send(input);
            setInput("");
          }}
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            maxLength={1000}
            autoFocus
            aria-label="Your message"
            placeholder={chat.listening ? "Listening…" : "Write a message…"}
            className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm outline-none focus:border-brand-500"
          />
          {chat.canListen && (
            <button
              type="button"
              onClick={chat.listening ? chat.quiet : chat.listen}
              aria-label={chat.listening ? "Stop listening" : "Speak"}
              className={`w-11 rounded-xl ${chat.listening ? "bg-red-500" : "bg-white/10 hover:bg-white/20"}`}
            >
              {chat.listening ? "⏹" : "🎙️"}
            </button>
          )}
          <button type="submit" disabled={chat.thinking} className="btn-primary !px-4 !py-2 text-sm">
            Send
          </button>
        </form>
      )}
      <a
        href="https://github.com/7XLabs/aiva"
        target="_blank"
        rel="noopener"
        className="pb-2.5 text-center text-[11px] text-slate-500 hover:text-slate-300"
      >
        Powered by AIVA, open source
      </a>
    </main>
  );
}
