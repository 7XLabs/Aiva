// One live phone call over Twilio ConversationRelay. Twilio turns speech into
// text and text into speech; this decides what to say, starts talking on the
// first word the model writes, and shuts up the moment the caller cuts in.
// No sockets in here, so the whole thing can be tested without a phone.
// Protocol: https://www.twilio.com/docs/voice/conversationrelay
import { isSigned } from "../auth";
import { endConversation, takeTurn } from "../conversation";
import { editCall, getBusiness, getCall } from "../db";
import { getLanguage } from "../languages";
import type { Business } from "../types";

export const RELAY_PATH = "/ws/voice";

export interface RelayLine {
  send(message: Record<string, unknown>): void;
  close(): void;
}

export type Handoff = "ended" | "transfer";

// Ending the session may cut off speech that is still playing, so we first
// give the goodbye time to be heard: about 14 characters a second.
export const speakingTimeMs = (text: string) => Math.min(20_000, 1_200 + text.length * 70);

export class VoiceSession {
  private callId?: string;
  private business?: Business;
  private ready: Promise<void> = Promise.resolve();
  private abort?: AbortController;
  private turn: Promise<void> = Promise.resolve();
  private heard?: string;
  private ending?: NodeJS.Timeout;

  constructor(
    private readonly line: RelayLine,
    private readonly pause: (text: string) => number = speakingTimeMs
  ) {}

  async receive(raw: string): Promise<void> {
    let message: Record<string, any>;
    try {
      message = JSON.parse(raw);
    } catch {
      return;
    }
    switch (message.type) {
      case "setup":
        return (this.ready = this.setup(message));
      case "prompt":
        // With partial prompts enabled, only the finished sentence counts.
        if (message.last !== false) return this.prompt(String(message.voicePrompt ?? "").trim());
        return;
      case "dtmf":
        if (message.digit === "0") return this.prompt("I pressed 0. I want to speak to a person.");
        return;
      case "interrupt":
        return this.interrupt(String(message.utteranceUntilInterrupt ?? "").trim());
      case "error":
        console.error("[voice] relay error:", message.description);
    }
  }

  // The caller hung up or the connection dropped.
  async closed(): Promise<void> {
    await this.ready.catch(() => {});
    clearTimeout(this.ending);
    this.abort?.abort();
    await this.turn;
    if (this.callId) await endConversation(this.callId);
  }

  private async setup(message: Record<string, any>): Promise<void> {
    const { token, businessId } = message.customParameters ?? {};
    const callId = String(message.callSid ?? "");
    // Anyone can open a websocket. Only our own TwiML knows this signature.
    if (!isSigned("voice", `${callId}:${businessId}`, token)) return this.line.close();
    this.business = await getBusiness(businessId);
    if (!this.business || !(await getCall(callId))) return this.line.close();
    this.callId = callId;
  }

  private async prompt(text: string): Promise<void> {
    // A quick caller can be faster than the lookup in setup().
    await this.ready;
    if (!text || !this.callId) return;
    // Still talking after the goodbye? Then the call isn't over.
    clearTimeout(this.ending);
    this.abort?.abort();
    const abort = (this.abort = new AbortController());
    // One turn at a time: a booking that is under way finishes and is
    // recorded before the next sentence is answered.
    this.turn = this.turn.then(() => this.answer(text, abort.signal));
    return this.turn;
  }

  private async answer(text: string, signal: AbortSignal): Promise<void> {
    const call = await getCall(this.callId!);
    if (!call || !this.business) return;
    this.heard = undefined;
    try {
      const result = await takeTurn(this.business, call, text, {
        signal,
        heard: () => this.heard,
        onText: (token) => {
          if (!signal.aborted) this.line.send({ type: "text", token, last: false });
        },
        onLanguage: (code) => {
          const locale = getLanguage(code).twilioLocale;
          this.line.send({ type: "language", ttsLanguage: locale, transcriptionLanguage: locale });
        },
      });
      if (result.interrupted) return;
      this.line.send({ type: "text", token: "", last: true });

      const next: Handoff | undefined = result.events.includes("transfer_requested")
        ? "transfer"
        : result.events.includes("call_ended")
          ? "ended"
          : undefined;
      if (next && !signal.aborted) {
        this.ending = setTimeout(
          () => this.line.send({ type: "end", handoffData: JSON.stringify({ next }) }),
          this.pause(result.reply)
        );
      }
    } catch (err) {
      console.error("[voice] turn failed", err);
      this.line.send({
        type: "text",
        token: "I'm sorry, something went wrong. Could you say that again?",
        last: true,
      });
    }
  }

  private async interrupt(utterance: string): Promise<void> {
    clearTimeout(this.ending);
    const heard = utterance ? `${utterance}…` : "";
    if (this.abort && !this.abort.signal.aborted) {
      this.heard = heard;
      this.abort.abort();
      // The reply may already be written and only be playing: then correct the
      // transcript, so AIVA doesn't assume the caller heard the rest.
      const wasWriting = this.turn;
      this.turn = wasWriting.then(async () => {
        if (!this.callId || !utterance) return;
        await editCall(this.callId, (c) => {
          const last = c.transcript.at(-1);
          if (last?.role === "aiva" && last.text.length > heard.length) last.text = heard;
        });
      });
      return this.turn;
    }
  }
}
