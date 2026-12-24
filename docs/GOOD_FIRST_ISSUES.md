# Good first contributions

You can do all of these without an API key. `npm run dev` starts with the scripted receptionist, and the tests need nothing else.

## An hour or less

- **A template for another kind of business.** Copy a file in `templates/`, for example for a car workshop, a language school or a photographer, and register it in `lib/templates.ts`.
- **A model report.** Run `npm run eval` with a model you use and open a "Model report" issue with the result.
- **Better words in your language.** The phrases in `lib/phrases.ts` and `lib/smsTemplates.ts` should sound like a person at a front desk.

## An evening

- **A new language.** Extend `lib/languages.ts`, `lib/phrases.ts` and `lib/smsTemplates.ts`.
- **Monthly bookings.** `lib/recurrence.ts` knows weekly and every two weeks.
- **Waitlist entries that expire** after their date has passed.
- **More dishes, more options.** Let `take_order` handle extras with a price, such as extra cheese.

## A weekend

- **Another phone provider.** `lib/realtime/session.ts` doesn't know about sockets or Twilio accounts, so Telnyx or SIP could reuse it.
- **Two-way calendar sync** with Google Calendar or Cal.com, so busy times there block slots here.
- **Another store.** Implement `StoreAdapter` for SQLite or Redis.

Tell us in an issue before you start on the bigger ones, so two people don't build the same thing.
