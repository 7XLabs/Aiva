// Small, dependency-free language understanding for the demo brain: dates,
// times, names, phone numbers and "two margherita pizzas" out of plain English.
import type { LocalNow } from "../time";
import { addDays } from "../recurrence";

const NUMBER_WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, couple: 2, three: 3, four: 4, five: 5,
  six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
};
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const FILLER = new Set(
  "a an the and or of for to in on at is are do does you your we our i my me it this that with have has can could would like want need please get any what which how when there be will book booking appointment appointments service session order"
    .split(" ")
);

const PHONE = /\+?\(?\d[\d\s().-]{6,}\d/;

export function toNumber(word: string): number | undefined {
  if (/^\d{1,2}$/.test(word)) return Number(word);
  return NUMBER_WORDS[word];
}

export function tokens(text: string): string[] {
  return (text.toLowerCase().normalize("NFKD").match(/[\p{L}\p{N}]+/gu) ?? []).map((w) =>
    w.length > 1 && w in NUMBER_WORDS && w !== "an" ? String(NUMBER_WORDS[w]) : w
  );
}

export const contentTokens = (text: string) =>
  tokens(text).filter((t) => !FILLER.has(t) && (t.length > 1 || /\d/.test(t)));

// "color" ~ "coloring", "vaccine" ~ "vaccination", "pizzas" ~ "pizza"
export function similar(a: string, b: string): boolean {
  if (a === b) return true;
  if (/\d/.test(a + b)) return false;
  let shared = 0;
  while (shared < a.length && a[shared] === b[shared]) shared++;
  return shared >= 4 && shared >= Math.min(a.length, b.length) - 1;
}

export function parsePhone(text: string): string | undefined {
  const m = PHONE.exec(text.replace(/\d{4}-\d{2}-\d{2}/g, " "));
  return m && m[0].replace(/\D/g, "").length >= 7 ? m[0].trim() : undefined;
}

export function parseDate(text: string, now: LocalNow): string | undefined {
  const t = text.toLowerCase();
  const iso = /\b\d{4}-\d{2}-\d{2}\b/.exec(t);
  if (iso) return iso[0];
  if (/day after tomorrow/.test(t)) return addDays(now.date, 2);
  if (/\btomorrow\b/.test(t)) return addDays(now.date, 1);
  if (/\b(today|tonight|this (morning|afternoon|evening))\b/.test(t)) return now.date;

  const month = MONTHS.join("|");
  const named =
    new RegExp(`\\b(?<m>${month})[a-z]*\\.? (?<d>\\d{1,2})(?:st|nd|rd|th)?\\b`).exec(t) ??
    new RegExp(`\\b(?<d>\\d{1,2})(?:st|nd|rd|th)?(?: of)? (?<m>${month})[a-z]*\\b`).exec(t);
  if (named) {
    const { m, d } = named.groups!;
    const year = Number(now.date.slice(0, 4));
    const tail = `${String(MONTHS.indexOf(m) + 1).padStart(2, "0")}-${d.padStart(2, "0")}`;
    return `${year}-${tail}` < now.date ? `${year + 1}-${tail}` : `${year}-${tail}`;
  }

  const day = WEEKDAYS.findIndex((w) => new RegExp(`\\b${w}s?\\b`).test(t));
  if (day >= 0) {
    const today = WEEKDAYS.indexOf(now.weekday.toLowerCase());
    return addDays(now.date, (day - today + 7) % 7 || 7);
  }
  if (/\bweekend\b/.test(t)) {
    const today = WEEKDAYS.indexOf(now.weekday.toLowerCase());
    return addDays(now.date, (6 - today + 7) % 7);
  }
  return undefined;
}

// "In the afternoon": the middle of it to search around, and where it ends.
export function partOfDay(text: string): { from: string; to: string; middle: string } | undefined {
  const t = text.toLowerCase();
  if (/\bgood (morning|afternoon|evening)\b/.test(t)) return undefined;
  if (/\bmorning\b/.test(t)) return { from: "00:00", to: "11:59", middle: "10:00" };
  if (/\bafternoon\b/.test(t)) return { from: "12:00", to: "17:30", middle: "14:30" };
  if (/\b(evening|tonight|after work)\b/.test(t)) return { from: "17:00", to: "23:59", middle: "19:00" };
  return undefined;
}

// offered: times the receptionist just suggested, so "10 works" is enough.
export function parseTime(text: string, offered: string[] = []): string | undefined {
  const t = text.toLowerCase().replace(/\d{4}-\d{2}-\d{2}/g, " ").replace(PHONE, " ");
  const at = (h: number, m = 0) => `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;

  const m12 = /\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m|p\.?m)\b/.exec(t);
  if (m12) {
    const h = (Number(m12[1]) % 12) + (m12[3][0] === "p" ? 12 : 0);
    return at(h, Number(m12[2] ?? 0));
  }
  const late = /\b(tonight|night|evening|afternoon)\b/.test(t);
  const early = /\bmorning\b/.test(t);
  const m24 = /\b(\d{1,2}):(\d{2})\b/.exec(t);
  const bare = /\b(?:at|around|by)\s+(\d{1,2})\b(?!\s*(?:people|guests|st|nd|rd|th))|\b(\d{1,2})\s*o'?clock/.exec(t);
  if (m24 || bare) {
    let h = Number(m24 ? m24[1] : (bare![1] ?? bare![2]));
    const min = Number(m24?.[2] ?? 0);
    if (h > 23) return undefined;
    // "at 3" and "7:30" mean the afternoon or evening at a front desk.
    if (h >= 1 && h < (late ? 12 : 8) && !early && !m24?.[1].startsWith("0")) h += 12;
    return at(h, min);
  }
  if (/\b(noon|midday)\b/.test(t)) return "12:00";
  if (offered.length) {
    if (/\bfirst\b/.test(t)) return offered[0];
    if (/\b(second|middle)\b/.test(t)) return offered[1];
    if (/\b(last|latest)\b/.test(t)) return offered.at(-1);
    for (const word of tokens(t)) {
      const n = toNumber(word);
      const hit = n && offered.find((o) => Number(o.slice(0, 2)) % 12 === n % 12);
      if (hit) return hit;
    }
  }
  return undefined;
}

const NAME = "(\\p{Lu}[\\p{L}'’.-]+(?:\\s+\\p{Lu}[\\p{L}'’.-]*){0,2})";
const NAME_LEAD = new RegExp(
  `(?:[Mm]y name is|[Mm]y name's|[Nn]ame is|[Uu]nder|[Tt]his is|I am|I'm|I’m|[Ii]t's|[Nn]ame:)\\s+${NAME}`,
  "u"
);
const NOT_A_NAME = /^(monday|tuesday|wednesday|thursday|friday|saturday|sunday|yes|no|ok|okay|sure|please|thanks|hi|hello)$/i;

const SIGNED = /(?:^|[.!?,]\s*)(\p{Lu}[\p{L}'’-]+(?: \p{Lu}[\p{L}'’-]+){1,2}),? (?:my number is )?(?=\+?\(?\d[\d\s().-]{6,})/u;

export function parseName(text: string, askedForIt = false): string | undefined {
  const lead = NAME_LEAD.exec(text);
  if (lead && !NOT_A_NAME.test(lead[1])) return lead[1].replace(/[.,]+$/, "");
  // "Maria Lopez, 555 010 7788"
  const signed = SIGNED.exec(text);
  if (signed && !NOT_A_NAME.test(signed[1])) return signed[1];
  if (!askedForIt || /\b(allerg\w*|order|place|please|book)\b/i.test(text)) return undefined;
  const rest = text
    .replace(PHONE, " ")
    .replace(/\b(it'?s|i'?m|i am|my name is|name is|this is|sure|yes|ok|okay|and|my|number|phone|is|the|under|for)\b/gi, " ")
    .replace(/[^\p{L}\s'’-]/gu, " ")
    .trim()
    .split(/\s+/)
    .filter((w) => w && !NOT_A_NAME.test(w));
  if (!rest.length || rest.length > 4) return undefined;
  return rest.map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
}

export interface Named {
  name: string;
}

// The entry the text is talking about, if one stands out. Exact words beat
// similar ones, and "haircut" means Haircut before Haircut and Beard.
export function matchOne<T extends Named>(text: string, items: T[]): T | undefined {
  const said = contentTokens(text);
  const scored = items
    .map((item) => {
      const name = contentTokens(item.name);
      const hits = name.filter((t) => said.some((s) => similar(s, t)));
      const exact = hits.filter((t) => said.includes(t)).length;
      return { item, score: hits.length + exact + hits.length / (name.length * 10 || 1) };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  if (!scored.length || scored[0].score === scored[1]?.score) return undefined;
  return scored[0].item;
}

// Every menu item in the text with its quantity: "two margherita pizzas and
// a tiramisu" → 2 × Margherita Pizza, 1 × Tiramisu.
export function matchItems<T extends Named>(text: string, menu: T[]): { item: T; quantity: number }[] {
  const said = tokens(text);
  const found: { item: T; quantity: number; at: number }[] = [];
  for (const item of menu) {
    // Words that point to this item and nothing else on the menu.
    const own = contentTokens(item.name).filter(
      (t) => !menu.some((o) => o !== item && contentTokens(o.name).some((x) => similar(x, t)))
    );
    const at = said.findIndex((s) => own.some((t) => similar(s, t)));
    if (at < 0) continue;
    let quantity = 1;
    for (let i = at - 1; i >= Math.max(0, at - 3); i--) {
      if (found.some((f) => f.at === i)) break;
      const n = toNumber(said[i]);
      if (n) {
        quantity = n;
        break;
      }
    }
    found.push({ item, quantity, at });
  }
  return found.sort((a, b) => a.at - b.at).map(({ item, quantity }) => ({ item, quantity }));
}

const SPEECH: [string, RegExp][] = [
  ["hi", /\p{Script=Devanagari}/u],
  ["ja", /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u],
  ["es", /[¿¡]|\b(hola|quiero|quisiera|tienen|gracias|cita|reservar|hablan|español|buenos|buenas)\b/i],
  ["fr", /\b(bonjour|bonsoir|je|voudrais|avez|vous|merci|réserver|rendez)\b/i],
  ["de", /\b(guten|ich|möchte|haben|sie|danke|termin|buchen|bitte)\b/i],
  ["pt", /\b(olá|vocês|você|obrigad[oa]|gostaria|marcar|consulta|têm)\b/i],
  ["it", /\b(buongiorno|buonasera|ciao|vorrei|avete|grazie|prenotare|appuntamento)\b/i],
];

export function detectLanguage(text: string): string | undefined {
  return SPEECH.find(([, pattern]) => pattern.test(text))?.[0];
}

export function spokenDate(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function spokenTime(time: string): string {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
}
