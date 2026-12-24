// What the model sees: tool names, when to use them, and their inputs.
// Written once in plain JSON Schema so every LLM provider can use them.
import { LANGUAGES } from "../languages";

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: "object";
    properties: Record<string, unknown>;
    required: string[];
  };
}

const str = (description?: string) => (description ? { type: "string", description } : { type: "string" });
const DATE = str("Date as YYYY-MM-DD");
const TIME = str("Time as 24h HH:mm");
const SERVICE = str("Exact name of one of the business's services");
const PHONE = str("The customer's phone number. Omit to use the number they are calling from.");

function tool(
  name: string,
  description: string,
  properties: Record<string, unknown>,
  required: string[]
): ToolDefinition {
  return { name, description, parameters: { type: "object", properties, required } };
}

export const agentTools: ToolDefinition[] = [
  tool(
    "check_availability",
    "Check whether an appointment slot is free. Call this BEFORE booking whenever the caller proposes a date and time.",
    { date: DATE, time: TIME, service_name: SERVICE },
    ["date", "time"]
  ),
  tool(
    "find_free_slots",
    "Get genuinely free appointment slots for a date, spread over the day or closest to near_time. Call when the caller's preferred slot is taken, or when they ask 'what times do you have?'. Offer at most 2-3 of the returned times.",
    {
      date: DATE,
      service_name: SERVICE,
      near_time: str("24h HH:mm. The time the caller would like, to get the closest free ones"),
    },
    ["date"]
  ),
  tool(
    "book_appointment",
    "Book an appointment once the caller has confirmed service, date, time, name and phone number. Only call after check_availability shows the slot is free.",
    {
      customer_name: str(),
      customer_phone: PHONE,
      service_name: SERVICE,
      date: DATE,
      time: TIME,
      notes: str("Optional extra details from the caller"),
    },
    ["customer_name", "service_name", "date", "time"]
  ),
  tool(
    "book_recurring_appointment",
    "Book a standing appointment repeating weekly or every two weeks (books the next 4 occurrences). Use ONLY when the caller explicitly asks for a repeating booking ('every Tuesday', 'same time every week'). Confirm service, weekday, time, name and phone first.",
    {
      customer_name: str(),
      customer_phone: PHONE,
      service_name: SERVICE,
      first_date: str("First occurrence, YYYY-MM-DD"),
      time: TIME,
      recurrence: { type: "string", enum: ["weekly", "biweekly"] },
    },
    ["customer_name", "service_name", "first_date", "time", "recurrence"]
  ),
  tool(
    "take_order",
    "Place a food order after the caller has confirmed every item, quantity, pickup/delivery choice, name and phone number. Restaurants only.",
    {
      customer_name: str(),
      customer_phone: PHONE,
      items: {
        type: "array",
        description: "Ordered items with quantities",
        items: {
          type: "object",
          properties: {
            name: str("Exact menu item name"),
            quantity: { type: "integer" },
            notes: str("Changes to this item, e.g. 'no onions'"),
          },
          required: ["name", "quantity"],
        },
      },
      order_type: { type: "string", enum: ["pickup", "delivery"] },
      address: str("Required for delivery orders"),
    },
    ["customer_name", "items", "order_type"]
  ),
  tool(
    "lookup_my_appointments",
    "Find a caller's upcoming appointments. Call when the caller asks about, wants to change, or wants to cancel an existing booking.",
    {
      customer_phone: PHONE,
      customer_name: str("Name on the booking. Needed when they booked with a different number than the one they are using now."),
    },
    []
  ),
  tool(
    "cancel_appointment",
    "Cancel an existing appointment. Only call after lookup_my_appointments confirmed which appointment, and the caller explicitly confirmed the cancellation.",
    { appointment_id: str("ID from lookup_my_appointments") },
    ["appointment_id"]
  ),
  tool(
    "reschedule_appointment",
    "Move an existing appointment to a new date and time. Only call after lookup_my_appointments identified the appointment and the caller confirmed the new slot.",
    { appointment_id: str("ID from lookup_my_appointments"), new_date: DATE, new_time: TIME },
    ["appointment_id", "new_date", "new_time"]
  ),
  tool(
    "join_waitlist",
    "Put the caller on the waitlist for a fully-booked date. Offer this when find_free_slots returns nothing for the caller's preferred date and they don't want another day.",
    { customer_name: str(), customer_phone: PHONE, service_name: SERVICE, date: DATE },
    ["customer_name", "service_name", "date"]
  ),
  tool(
    "request_callback",
    "Log a callback request or follow-up task for the staff. Call when the caller wants a human to call them back, has a question you cannot answer, or asks for something requiring staff action (prescription refills, complaints, special requests).",
    { summary: str("One sentence describing what the staff should do"), customer_phone: PHONE },
    ["summary"]
  ),
  tool(
    "set_language",
    "Switch the conversation language. Call IMMEDIATELY when the caller speaks, or asks for, a different language than the current one — this retunes the phone line's voice and speech recognition. Then reply in that language.",
    {
      language: {
        type: "string",
        enum: LANGUAGES.map((l) => l.code),
        description: "ISO 639-1 code of the caller's language",
      },
    },
    ["language"]
  ),
  tool(
    "transfer_to_human",
    "Transfer the call to a human staff member. Call when the caller explicitly asks for a person, is upset, or has a request you cannot handle.",
    { reason: str("Short reason for the transfer") },
    ["reason"]
  ),
  tool(
    "end_call",
    "Hang up politely. Call only when the caller has said goodbye or confirmed they need nothing else, and say a short goodbye in the same turn.",
    {},
    []
  ),
];
