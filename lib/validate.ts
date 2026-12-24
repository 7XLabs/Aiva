// Turns untrusted JSON into a Business, field by field. Unknown keys are
// dropped, so an import or a dashboard edit can't smuggle anything in.
import { LANGUAGES } from "./languages";
import { isRealDate, isValidTimezone } from "./time";
import { BUSINESS_TYPES, type Business, type BusinessType } from "./types";

type Raw = Record<string, unknown>;

export class InvalidBusiness extends Error {}

const text = (v: unknown, max = 500) => (typeof v === "string" ? v.trim().slice(0, max) : "");

function amount(v: unknown, what: string): number {
  const n = Number(v ?? 0);
  if (!Number.isFinite(n) || n < 0) throw new InvalidBusiness(`${what} must be zero or more.`);
  return n;
}

function rows<T extends { id: string }>(
  value: unknown,
  prefix: string,
  read: (row: Raw) => Omit<T, "id">
): T[] {
  if (!Array.isArray(value)) return [];
  if (value.length > 500) throw new InvalidBusiness("Too many entries in one list (500 at most).");
  const ids = new Set<string>();
  return value.map((row, i) => {
    const raw = (row ?? {}) as Raw;
    let id = text(raw.id, 60) || `${prefix}_${i + 1}`;
    while (ids.has(id)) id += "x";
    ids.add(id);
    return { id, ...read(raw) } as T;
  });
}

function named(raw: Raw, what: string): string {
  const name = text(raw.name, 120);
  if (!name) throw new InvalidBusiness(`Every ${what} needs a name.`);
  return name;
}

export function parseBusiness(input: unknown, id: string): Business {
  const raw = (input ?? {}) as Raw;
  const name = text(raw.name, 120);
  if (!name) throw new InvalidBusiness("The business needs a name.");
  if (!BUSINESS_TYPES.includes(raw.type as BusinessType)) {
    throw new InvalidBusiness(`Type must be one of: ${BUSINESS_TYPES.join(", ")}.`);
  }
  if (!Array.isArray(raw.services) || !Array.isArray(raw.faqs)) {
    throw new InvalidBusiness("Services and FAQs must be lists.");
  }

  const timezone = text(raw.timezone);
  if (timezone && !isValidTimezone(timezone)) {
    throw new InvalidBusiness(`"${timezone}" isn't a time zone. Use a name like Europe/Berlin.`);
  }
  const currency = text(raw.currency).toUpperCase();
  if (currency && !/^[A-Z]{3}$/.test(currency)) {
    throw new InvalidBusiness("Currency must be a three-letter code like USD or INR.");
  }
  const webhookUrl = text(raw.webhookUrl, 2000);
  if (webhookUrl && !/^https?:\/\//i.test(webhookUrl)) {
    throw new InvalidBusiness("The webhook URL must start with http:// or https://.");
  }

  const known = LANGUAGES.map((l) => l.code);
  const languages = Array.isArray(raw.languages)
    ? raw.languages.filter((l): l is string => known.includes(String(l)))
    : [];
  const holidays = Array.isArray(raw.holidays)
    ? [...new Set(raw.holidays.map(String).filter(isRealDate))].sort()
    : [];

  return {
    id,
    name,
    type: raw.type as BusinessType,
    phone: text(raw.phone, 40),
    staffPhone: text(raw.staffPhone, 40) || undefined,
    address: text(raw.address),
    hours: text(raw.hours) || "Mon–Fri 9:00–17:00",
    timezone: timezone || undefined,
    currency: currency || undefined,
    holidays: holidays.length ? holidays : undefined,
    announcement: text(raw.announcement) || undefined,
    greeting: text(raw.greeting) || undefined,
    webhookUrl: webhookUrl || undefined,
    languages: languages.length ? languages : ["en"],
    services: rows(raw.services, "svc", (s) => {
      const minutes = Math.round(Number(s.durationMinutes ?? 30));
      if (!(minutes >= 5 && minutes <= 720)) {
        throw new InvalidBusiness("Services must last between 5 minutes and 12 hours.");
      }
      return { name: named(s, "service"), durationMinutes: minutes, price: amount(s.price, "Prices") };
    }),
    faqs: rows<Business["faqs"][number]>(raw.faqs, "faq", (f) => ({
      question: text(f.question, 300),
      answer: text(f.answer, 2000),
    })).filter((f) => f.question && f.answer),
    ...(Array.isArray(raw.menu)
      ? {
          menu: rows(raw.menu, "menu", (m) => ({
            name: named(m, "menu item"),
            description: text(m.description),
            price: amount(m.price, "Prices"),
            category: text(m.category, 80) || "Menu",
            available: m.available !== false,
          })),
        }
      : {}),
    ...(Array.isArray(raw.rooms)
      ? {
          rooms: rows(raw.rooms, "room", (r) => ({
            name: named(r, "room"),
            pricePerNight: amount(r.pricePerNight, "Prices"),
            capacity: Math.max(1, Math.round(amount(r.capacity ?? 1, "Capacity"))),
            available: Math.round(amount(r.available, "Available rooms")),
          })),
        }
      : {}),
  };
}
