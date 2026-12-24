# Questions and answers

### Is it really free?

The code is, under the MIT license, also for commercial use. You pay your phone provider, your model provider and your server directly.

### What works without an API key?

The whole app with a scripted receptionist: bookings, orders, cancellations, FAQs, the dashboard and the widget. It understands typical English sentences and nothing more. Free conversation, other languages and setup from a description need a model.

### Which model should I use?

The default is Claude Opus 5.6. For anything else, run `npm run eval`: it plays ten conversations and checks the outcomes. Small local models often struggle with tools, so try before you put one on a phone line.

### Can everything stay on my own server?

Web chat can: use a local model with Ollama or vLLM and the file or Postgres store. Phone calls and SMS always go through Twilio.

### Which languages does it speak?

English, Hindi, Spanish, French, German, Italian, Portuguese and Japanese. To add one, extend `lib/languages.ts`, `lib/phrases.ts` and `lib/smsTemplates.ts`.

### Can two people get the same appointment?

No. The slot is checked again inside a lock at the moment of booking, and a test sends ten callers after the same slot at once.

### Can it make things up?

A model can say something wrong. It can't create a wrong record: bookings, prices and totals come from checked tools. Your instructions, hours and FAQs decide the rest, so keep them current and read a few transcripts in the first week.

### What if the model or the network fails?

The caller hears an apology and is transferred to `staffPhone`. If nobody picks up, or there is no such number, a callback task lands in the dashboard.

### Do I keep my phone number?

Yes. Forward it to your Twilio number, or port it.

### Can I run it for my clients?

Yes. The easiest and safest way is one install per client: everybody with the dashboard token sees every business in that install.

### How is this different from Vapi, Retell or a contact-center product?

Those are hosted platforms for building voice agents of any kind. AIVA is a finished receptionist you run yourself, with the calendar, orders, dashboard and widget included. If you need call-center volumes or your own speech models, a platform is the better choice.
