// Ready-made businesses. Add one by dropping a JSON file in /templates and
// listing it here — no TypeScript needed beyond the two lines.
import barber from "@/templates/barber.json";
import dentist from "@/templates/dentist.json";
import gym from "@/templates/gym.json";
import lawFirm from "@/templates/law-firm.json";
import pizzeria from "@/templates/pizzeria.json";
import plumber from "@/templates/plumber.json";
import realEstate from "@/templates/real-estate.json";
import vet from "@/templates/vet.json";

const TEMPLATES = {
  dentist,
  barber,
  "law-firm": lawFirm,
  plumber,
  gym,
  "real-estate": realEstate,
  vet,
  pizzeria,
};

export interface TemplateInfo {
  id: string;
  emoji: string;
  label: string;
  services: number;
  faqs: number;
}

export const listTemplates = (): TemplateInfo[] =>
  Object.entries(TEMPLATES).map(([id, t]) => ({
    id,
    emoji: t.emoji,
    label: t.label,
    services: t.services.length,
    faqs: t.faqs.length,
  }));

export const getTemplate = (id: string): unknown =>
  Object.hasOwn(TEMPLATES, id) ? TEMPLATES[id as keyof typeof TEMPLATES] : undefined;
