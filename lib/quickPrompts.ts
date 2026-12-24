import type { BusinessType } from "./types";

// One-tap conversation starters for the demo, tailored per business type.
export const QUICK_PROMPTS: Record<BusinessType, string[]> = {
  clinic: [
    "I'd like to book a checkup tomorrow at 3pm",
    "Do you accept walk-ins?",
    "What times are free on Friday?",
  ],
  salon: [
    "Can I get a haircut this Saturday?",
    "How much is hair coloring?",
    "I need to reschedule my appointment",
  ],
  restaurant: [
    "I'd like to order two margherita pizzas for pickup",
    "Do you have vegan options?",
    "Hola, ¿tienen mesa para cuatro?",
  ],
  hotel: [
    "Do you have a king room this weekend?",
    "What time is check-in?",
    "Book a spa appointment for tomorrow",
  ],
  general: ["I'd like to book an appointment", "What are your opening hours?", "What do you offer?"],
};
