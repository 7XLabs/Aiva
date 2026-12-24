// AI self-onboarding: the owner describes their business in plain language
// and the model generates the full AIVA configuration — services, FAQs, menu,
// rooms, languages — via structured output.
import { newId } from "./db";
import { getBrain } from "./llm";
import { isValidTimezone } from "./time";
import { BUSINESS_TYPES, type Business, type BusinessType } from "./types";

const BUSINESS_SCHEMA = {
  type: "object" as const,
  properties: {
    name: { type: "string" },
    type: { type: "string", enum: [...BUSINESS_TYPES], description: "Use general when none of the others fit" },
    phone: { type: "string", description: "Phone number if mentioned, else empty string" },
    address: { type: "string", description: "Address if mentioned, else empty string" },
    hours: { type: "string", description: "Opening hours, e.g. 'Mon-Fri 9:00-13:00, 14:00-18:00, Sat 10:00-14:00'" },
    timezone: { type: "string", description: "IANA time zone for the address, e.g. 'America/New_York'. Empty string if unknown." },
    currency: { type: "string", description: "ISO 4217 code of the prices, e.g. 'USD', 'INR', 'EUR'" },
    languages: {
      type: "array",
      items: { type: "string", enum: ["en", "hi", "es", "fr", "de", "it", "pt", "ja"] },
      description: "Languages AIVA should answer in. Always include 'en'.",
    },
    services: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          durationMinutes: { type: "integer" },
          price: { type: "number" },
        },
        required: ["name", "durationMinutes", "price"],
        additionalProperties: false,
      },
    },
    faqs: {
      type: "array",
      items: {
        type: "object",
        properties: {
          question: { type: "string" },
          answer: { type: "string" },
        },
        required: ["question", "answer"],
        additionalProperties: false,
      },
      description:
        "6-10 FAQs a caller would actually ask, answered from the description. Never invent facts: where the description is silent, put [FILL IN] in the answer.",
    },
    menu: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          description: { type: "string" },
          price: { type: "number" },
          category: { type: "string" },
        },
        required: ["name", "description", "price", "category"],
        additionalProperties: false,
      },
      description: "Menu items. Only for restaurants; empty otherwise.",
    },
    rooms: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          pricePerNight: { type: "number" },
          capacity: { type: "integer" },
          available: { type: "integer" },
        },
        required: ["name", "pricePerNight", "capacity", "available"],
        additionalProperties: false,
      },
      description: "Room types. Only for hotels; empty otherwise.",
    },
  },
  required: [
    "name", "type", "phone", "address", "hours", "timezone", "currency",
    "languages", "services", "faqs", "menu", "rooms",
  ],
  additionalProperties: false,
};

interface GeneratedBusiness {
  name: string;
  type: BusinessType;
  phone: string;
  address: string;
  hours: string;
  timezone: string;
  currency: string;
  languages: string[];
  services: { name: string; durationMinutes: number; price: number }[];
  faqs: { question: string; answer: string }[];
  menu: { name: string; description: string; price: number; category: string }[];
  rooms: { name: string; pricePerNight: number; capacity: number; available: number }[];
}

export async function generateBusiness(description: string): Promise<Business> {
  const raw = await getBrain().json<GeneratedBusiness>({
    name: "business_setup",
    schema: BUSINESS_SCHEMA,
    maxTokens: 8192,
    prompt: `A business owner wants an AI receptionist. From their description below, produce the complete receptionist configuration. Suggest realistic services and durations for this kind of business when they give none.\n\nDescription:\n${description}`,
  });

  const business: Business = {
    id: newId("biz"),
    name: raw.name,
    type: raw.type,
    phone: raw.phone,
    address: raw.address,
    hours: raw.hours,
    ...(isValidTimezone(raw.timezone) ? { timezone: raw.timezone } : {}),
    ...(/^[A-Z]{3}$/.test(raw.currency) ? { currency: raw.currency } : {}),
    languages: raw.languages?.length ? raw.languages : ["en"],
    services: (raw.services ?? []).map((s, i) => ({
      id: `svc_${i}`,
      name: s.name,
      durationMinutes: s.durationMinutes,
      price: s.price,
    })),
    faqs: (raw.faqs ?? []).map((f, i) => ({
      id: `f${i}`,
      question: f.question,
      answer: f.answer,
    })),
  };

  if (raw.type === "restaurant" && raw.menu?.length) {
    business.menu = raw.menu.map((m, i) => ({
      id: `m${i}`,
      name: m.name,
      description: m.description,
      price: m.price,
      category: m.category,
      available: true,
    }));
  }
  if (raw.type === "hotel" && raw.rooms?.length) {
    business.rooms = raw.rooms.map((r, i) => ({
      id: `r${i}`,
      name: r.name,
      pricePerNight: r.pricePerNight,
      capacity: r.capacity,
      available: r.available,
    }));
  }

  return business;
}
