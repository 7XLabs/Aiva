"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ToolTrace } from "./agent";

export const SPEECH_LOCALES: Record<string, string> = {
  en: "en-US", hi: "hi-IN", es: "es-ES", fr: "fr-FR",
  de: "de-DE", it: "it-IT", pt: "pt-BR", ja: "ja-JP",
};

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  trace?: ToolTrace[];
  seconds?: number; // how long AIVA took
}

export interface CallInsight {
  summary?: string;
  sentiment?: string;
  actionItems?: string[];
  upsellOpportunity?: string;
}

const newCallId = () => {
  // randomUUID only exists on https and localhost.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return `web_${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
};

const speechRecognition = () =>
  (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

const post = (url: string, body: object) =>
  fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

// One conversation with AIVA in the browser: messages, microphone and voice.
// The demo page and the embeddable widget are two skins over this.
export function useChat(businessId: string, options: { speak?: boolean } = {}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [language, setLanguage] = useState("en");
  const [thinking, setThinking] = useState(false);
  const [listening, setListening] = useState(false);
  const [canListen, setCanListen] = useState(false);
  const [ended, setEnded] = useState(false);
  const callId = useRef("");
  const recognition = useRef<any>(null);
  const speak = options.speak ?? false;

  useEffect(() => setCanListen(Boolean(speechRecognition())), []);

  const quiet = useCallback(() => {
    recognition.current?.stop();
    setListening(false);
    window.speechSynthesis?.cancel();
  }, []);

  const reset = useCallback(() => {
    quiet();
    callId.current = "";
    setMessages([]);
    setEnded(false);
    setThinking(false);
  }, [quiet]);

  // A different business is a different conversation.
  useEffect(() => reset, [businessId, reset]);

  async function send(raw: string) {
    const message = raw.trim();
    if (!message || thinking || ended) return;
    const id = (callId.current ||= newCallId());
    const started = performance.now();
    setMessages((m) => [...m, { role: "user", content: message }]);
    setThinking(true);

    let answer: ChatMessage;
    try {
      const res = await post("/api/chat", { businessId, message, callId: id, language });
      const data = await res.json();
      answer = {
        role: "assistant",
        content: data.reply ?? data.error ?? "Sorry, something went wrong. Please try again.",
        trace: data.trace,
        seconds: (performance.now() - started) / 1000,
      };
      if (callId.current !== id) return; // reset while we were waiting
      const spokenIn = SPEECH_LOCALES[data.language] ? data.language : language;
      setLanguage(spokenIn);
      if (data.events?.includes("call_ended")) setEnded(true);
      if (speak && window.speechSynthesis) {
        const utterance = new SpeechSynthesisUtterance(answer.content);
        utterance.lang = SPEECH_LOCALES[spokenIn];
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utterance);
      }
    } catch {
      answer = { role: "assistant", content: "Connection error. Please try again." };
    }
    if (callId.current !== id) return;
    setMessages((m) => [...m, answer]);
    setThinking(false);
  }

  function listen() {
    const Recognition = speechRecognition();
    if (!Recognition) return;
    window.speechSynthesis?.cancel();
    const rec = new Recognition();
    rec.lang = SPEECH_LOCALES[language];
    rec.interimResults = false;
    rec.onresult = (e: any) => void send(e.results[0][0].transcript);
    rec.onerror = rec.onend = () => setListening(false);
    recognition.current = rec;
    setListening(true);
    rec.start();
  }

  // Hangs up and returns the same post-call analysis a phone call gets.
  async function end(): Promise<CallInsight | null> {
    quiet();
    setEnded(true);
    if (!callId.current) return null;
    try {
      const res = await post("/api/calls/end", { callId: callId.current });
      return res.ok ? await res.json() : null;
    } catch {
      return null;
    }
  }

  return {
    messages, language, setLanguage, thinking, listening, canListen, ended,
    send, listen, quiet, reset, end,
  };
}
