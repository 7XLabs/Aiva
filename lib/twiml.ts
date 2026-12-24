// Tiny TwiML helpers — kept dependency-free (string XML) so the voice
// webhooks stay fast and easy to reason about.
import { getLanguage } from "./languages";

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function twimlResponse(inner: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?><Response>${inner}</Response>`;
}

// Say something, then listen for the caller's speech and post it to actionUrl.
export function sayAndGather(
  text: string,
  langCode: string,
  actionUrl: string
): string {
  const lang = getLanguage(langCode);
  return twimlResponse(
    `<Gather input="speech" language="${lang.twilioLocale}" speechTimeout="auto" action="${esc(
      actionUrl
    )}" method="POST">` +
      `<Say voice="${lang.twilioVoice}" language="${lang.twilioLocale}">${esc(text)}</Say>` +
      `</Gather>` +
      // If the caller stays silent, re-prompt once via the same action.
      `<Redirect method="POST">${esc(actionUrl)}</Redirect>`
  );
}

// Say something and end the call.
export function sayAndHangup(text: string, langCode: string): string {
  const lang = getLanguage(langCode);
  return twimlResponse(
    `<Say voice="${lang.twilioVoice}" language="${lang.twilioLocale}">${esc(text)}</Say><Hangup/>`
  );
}

// Say something and dial a human.
export function sayAndTransfer(
  text: string,
  langCode: string,
  humanNumber: string
): string {
  const lang = getLanguage(langCode);
  return twimlResponse(
    `<Say voice="${lang.twilioVoice}" language="${lang.twilioLocale}">${esc(text)}</Say>` +
      `<Dial>${esc(humanNumber)}</Dial>`
  );
}

// Hands the call to our websocket: Twilio transcribes and speaks, we stream
// words both ways. When it ends (or breaks) Twilio posts to actionUrl.
export function connectRelay(input: {
  url: string;
  actionUrl: string;
  greeting: string;
  language: string;
  languages: string[];
  parameters: Record<string, string>;
}): string {
  const locales = [...new Set([input.language, ...input.languages])].map(
    (code) => getLanguage(code).twilioLocale
  );
  return twimlResponse(
    `<Connect action="${esc(input.actionUrl)}" method="POST">` +
      `<ConversationRelay url="${esc(input.url)}" welcomeGreeting="${esc(input.greeting)}" language="${locales[0]}">` +
      locales.map((code) => `<Language code="${code}"/>`).join("") +
      Object.entries(input.parameters)
        .map(([name, value]) => `<Parameter name="${esc(name)}" value="${esc(value)}"/>`)
        .join("") +
      `</ConversationRelay></Connect>`
  );
}

// Reply to an SMS or WhatsApp message, or say nothing at all.
export function messageResponse(text?: string): string {
  return twimlResponse(text ? `<Message>${esc(text)}</Message>` : "");
}

export function dial(number: string): string {
  return twimlResponse(`<Dial>${esc(number)}</Dial>`);
}

export const hangup = () => twimlResponse("<Hangup/>");

export function xmlHeaders() {
  return { "Content-Type": "text/xml" };
}
