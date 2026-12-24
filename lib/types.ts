// Core domain types for AIVA

export const BUSINESS_TYPES = ["clinic", "salon", "restaurant", "hotel", "general"] as const;

// "general" covers everything else: law firms, plumbers, gyms, tutors…
export type BusinessType = (typeof BUSINESS_TYPES)[number];

export interface Business {
  id: string;
  name: string;
  type: BusinessType;
  phone: string;
  // Direct line for human transfers; falls back to `phone` when unset.
  staffPhone?: string;
  address: string;
  // Free text, e.g. "Mon–Fri 9:00–18:00, Sat 10:00–14:00" — see lib/hours.ts.
  hours: string;
  // IANA time zone ("Asia/Kolkata"). Falls back to the server's when unset.
  timezone?: string;
  // ISO 4217 code ("INR", "EUR"). Defaults to USD.
  currency?: string;
  // Dates (YYYY-MM-DD) the business is closed — holidays, maintenance days.
  holidays?: string[];
  // Short broadcast note read to every caller, e.g. "closed early for Diwali".
  announcement?: string;
  // Custom first line for new callers; {name} is replaced with the business name.
  greeting?: string;
  // Outbound webhook: AIVA POSTs booking/order/callback events here
  // (Zapier, n8n, Slack workflows, your own backend).
  webhookUrl?: string;
  languages: string[];
  services: Service[];
  faqs: Faq[];
  menu?: MenuItem[]; // restaurants only
  rooms?: RoomType[]; // hotels only
}

export interface Service {
  id: string;
  name: string;
  durationMinutes: number;
  price: number;
}

export interface Faq {
  id: string;
  question: string;
  answer: string;
}

export interface MenuItem {
  id: string;
  name: string;
  description: string;
  price: number;
  category: string;
  available: boolean;
}

export interface RoomType {
  id: string;
  name: string;
  pricePerNight: number;
  capacity: number;
  available: number;
}

export interface Appointment {
  id: string;
  businessId: string;
  customerName: string;
  customerPhone: string;
  serviceId: string;
  serviceName: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  // Minutes the slot occupies; drives duration-aware conflict checks.
  durationMinutes?: number;
  status: "confirmed" | "cancelled" | "completed" | "no_show";
  notes?: string;
  createdAt: string;
  // Set once the reminder engine has texted this appointment (dedup guard).
  reminderSentAt?: string;
  // Standing bookings ("every Tuesday at 10") share a seriesId.
  seriesId?: string;
  recurrence?: "weekly" | "biweekly";
}

export interface OrderItem {
  name: string;
  quantity: number;
  price: number;
  notes?: string;
}

export interface Order {
  id: string;
  businessId: string;
  customerName: string;
  customerPhone: string;
  items: OrderItem[];
  total: number;
  type: "pickup" | "delivery";
  address?: string;
  status: "pending" | "confirmed" | "ready" | "completed" | "cancelled";
  createdAt: string;
  // Set when the kitchen confirms — lets AIVA quote pickup times.
  estimatedReadyAt?: string;
}

export type Channel = "phone" | "web" | "sms" | "whatsapp";

export interface CallTranscriptTurn {
  role: "caller" | "aiva";
  text: string;
  timestamp: string;
}

export interface CallLog {
  id: string;
  businessId: string;
  callerPhone: string;
  language: string;
  channel?: Channel;
  startedAt: string;
  endedAt?: string;
  outcome:
    | "appointment_booked"
    | "order_taken"
    | "faq_answered"
    | "transferred"
    | "missed"
    | "in_progress";
  transcript: CallTranscriptTurn[];
  // What AIVA actually did ("Booked … Reference: appt_…"). Fed back on later
  // turns, so it never books twice and can still quote the reference.
  actions?: string[];
  // Post-call intelligence (written by the model after the call ends)
  summary?: string;
  sentiment?: "positive" | "neutral" | "negative";
  intent?: "booking" | "order" | "question" | "complaint" | "reschedule" | "other";
  resolved?: boolean; // did AIVA fully resolve the caller's need?
  actionItems?: string[];
  upsellOpportunity?: string;
  // Free-form note staff attach after reviewing the call.
  staffNote?: string;
}

// A caller waiting for a slot to open up on a full day. When a cancellation
// frees a slot, the first matching entry is notified by SMS automatically.
export interface WaitlistEntry {
  id: string;
  businessId: string;
  customerName: string;
  customerPhone: string;
  serviceName: string;
  date: string; // YYYY-MM-DD they want
  status: "waiting" | "notified" | "booked" | "expired";
  createdAt: string;
  notifiedAt?: string;
}

// A follow-up task for staff, created by AIVA (callback requests,
// unresolved questions, post-call action items).
export interface ActionItem {
  id: string;
  businessId: string;
  callId?: string;
  text: string;
  customerPhone?: string;
  done: boolean;
  createdAt: string;
}
