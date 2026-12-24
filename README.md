<div align="center">

# AIVA

### The open-source AI receptionist

Answers your phone, website chat, SMS and WhatsApp.<br>
Books the appointment or takes the order, then writes up the call.

[![CI](https://github.com/7XLabs/aiva/actions/workflows/ci.yml/badge.svg)](https://github.com/7XLabs/aiva/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/7XLabs/aiva)](https://github.com/7XLabs/aiva/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Stars](https://img.shields.io/github/stars/7XLabs/aiva?style=flat)](https://github.com/7XLabs/aiva/stargazers)

[Quick start](#quick-start) · [What it does](#what-it-does) · [Pick a model](#pick-a-model) · [Connect a phone](#connect-a-phone-number) · [Deploy](#deploy) · [Docs](#documentation)

<img src="docs/images/demo.gif" alt="A caller books a haircut in the browser demo while a side panel shows each calendar check AIVA makes" width="820">

</div>

## Quick start

You need Node.js 22 or newer. You don't need an API key, a Twilio account or a database.

```bash
git clone https://github.com/7XLabs/aiva.git
cd aiva
npm install
npm run dev
```

Open <http://localhost:3000/demo> and book something. Then look at <http://localhost:3000/dashboard>: the booking is there.

Without a key you talk to a small scripted receptionist. It isn't an AI and only knows English, but it uses the same calendar, menu and rules as the real thing. Add a key to `.env.local` when you want natural conversation in all languages:

```bash
ANTHROPIC_API_KEY=sk-ant-...
```

Want a full dashboard to click through? `npm run seed:demo` adds a week of made-up calls.

## What it does

| | |
|---|---|
| **Books appointments** | Knows opening hours, holidays, time zones and how long each service takes. Two callers can't get the same slot. Weekly bookings and a waitlist included. |
| **Takes orders** | Matches every item against your menu, refuses sold-out dishes and works out the total itself. |
| **Changes and cancels** | Callers manage their own bookings. From a line AIVA doesn't recognize, it asks for the name too. |
| **Answers questions** | From your services, prices and FAQs. |
| **Speaks 8 languages** | English, Hindi, Spanish, French, German, Italian, Portuguese and Japanese. Follows when the caller switches. |
| **Hands over** | Transfers to a person, or leaves your team a callback task. |
| **Writes up every call** | Transcript, summary, mood, follow-ups and ideas for the owner. |
| **Remembers people** | Greets returning callers by name, in the language they last used. |

<table>
<tr>
<td width="50%"><img src="docs/images/dashboard.webp" alt="Dashboard with call counts, revenue, a caller who needs attention and today's schedule"></td>
<td width="50%"><img src="docs/images/call.webp" alt="A call transcript in the dashboard with its summary and outcome"></td>
</tr>
<tr>
<td align="center"><sub>What needs attention today</sub></td>
<td align="center"><sub>Every conversation, with a summary</sub></td>
</tr>
</table>

### On your website

One line adds a chat bubble that books and answers:

```html
<script src="https://YOUR-AIVA/widget.js" data-business="biz_salon" async></script>
```

<img src="docs/images/widget.webp" alt="The AIVA chat widget open on a hair salon's website, quoting the price of a haircut" width="720">

## Pick a model

AIVA works with Claude and with any API that speaks the OpenAI chat format and supports tool calling.

| Provider | Put this in `.env.local` |
|---|---|
| **Claude** | `ANTHROPIC_API_KEY=…` |
| **OpenAI** | `LLM_BASE_URL=https://api.openai.com/v1` |
| **Gemini** | `LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai` |
| **Groq** | `LLM_BASE_URL=https://api.groq.com/openai/v1` |
| **OpenRouter** | `LLM_BASE_URL=https://openrouter.ai/api/v1` |
| **Ollama** (local) | `LLM_BASE_URL=http://localhost:11434/v1` |

For everything except Claude, also set `LLM_MODEL` and, if the provider wants one, `LLM_API_KEY`.

Models differ a lot in how well they use tools. `npm run eval` plays ten conversations with yours and checks the results: was the right slot booked, was the total correct, did it keep other customers' data to itself?

## Connect a phone number

1. Put AIVA on a public HTTPS address ([Deploy](#deploy)) and set `APP_URL` to it.
2. Add `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_PHONE_NUMBER`.
3. Copy the webhook URLs from **Dashboard → Knowledge → Connect AIVA** into your Twilio number.

There are two ways to talk:

- **Turn by turn** (default) works everywhere, including Vercel. The caller speaks, AIVA answers.
- **Realtime** starts speaking with the model's first words and stops when the caller cuts in. Set `VOICE_MODE=realtime` and run `npm run start:realtime` on a host that keeps a process alive. It uses Twilio ConversationRelay.

> Realtime voice is new in 0.4. It's covered by tests that play Twilio's side of the conversation, but it hasn't had much time on real phone lines yet. If you try it, [tell us how it went](https://github.com/7XLabs/aiva/issues).

SMS and WhatsApp use the same number and the same receptionist. Details are in [DEPLOYMENT.md](DEPLOYMENT.md).

## Deploy

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/7XLabs/aiva)
[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2F7XLabs%2Faiva&env=DATABASE_URL,DASHBOARD_TOKEN&envDescription=A%20Postgres%20URL%20and%20a%20secret%20for%20the%20dashboard&envLink=https%3A%2F%2Fgithub.com%2F7XLabs%2Faiva%2Fblob%2Fmain%2FDEPLOYMENT.md)

Or on your own machine, with Postgres:

```bash
docker compose up -d
```

In production the dashboard stays locked until you set `DASHBOARD_TOKEN`, because it holds customer names, numbers and transcripts.

## Set up your business

Open `/onboard` and start from one of eight templates (dentist, barber, law firm, plumber, gym, real estate, vet, pizzeria), or describe your business in a few sentences and let the model fill in services, prices and FAQs. Everything can be edited in the dashboard and applies to the next call.

It also connects to what you already use:

- **Calendar:** subscribe from Google, Apple or Outlook calendar
- **Webhooks:** send bookings, orders and tasks to Zapier, n8n or your own backend, [signed](docs/WEBHOOKS.md)
- **CSV and JSON:** export calls, orders and appointments, move a business between installs

## How it works

```mermaid
flowchart LR
  P[Phone] --> C
  W[Web chat and widget] --> C
  S[SMS and WhatsApp] --> C
  C[One conversation core] --> A[Agent]
  A <--> M[Claude, OpenAI-compatible<br>or local model]
  A <--> T[13 checked tools]
  T <--> D[(JSON file or Postgres)]
  C --> I[Summary, tasks, insights]
  I --> D
  D --> U[Dashboard, calendar, webhooks]
```

The model decides what to say. It doesn't decide what is true. Every tool checks its own input: a booking looks at the calendar again while holding a lock, an order gets its prices from the menu, and nobody hears about a booking before showing it is theirs. When something doesn't fit, the tool tells the model why, so it can offer something that does.

More in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## What it isn't

- **Not a medical or legal adviser.** It books the visit and leaves the rest to people.
- **Not multi-tenant.** One install can run several businesses, but everyone with the token sees all of them.
- **Not free to run at scale.** The code is MIT. Your phone provider and your model provider still send bills.
- **Not a compliance package.** Recording, consent and data protection rules differ by country. Check yours before real customers call.

## Roadmap

- [ ] Google Calendar and Cal.com in both directions
- [ ] Other phone providers (SIP, Telnyx, Vonage)
- [ ] A list of models that pass every eval, with cost per call
- [ ] Outgoing calls for reminders
- [ ] Accounts and roles for teams

Missing something? [Open an issue](https://github.com/7XLabs/aiva/issues). If you'd like to build it, [start here](docs/GOOD_FIRST_ISSUES.md).

## Documentation

[Deployment](DEPLOYMENT.md) · [API](docs/API.md) · [Architecture](docs/ARCHITECTURE.md) · [Webhooks](docs/WEBHOOKS.md) · [FAQ](docs/FAQ.md) · [Changelog](CHANGELOG.md) · [Security](SECURITY.md)

## Contributing

Bug reports, translations, templates for new kinds of businesses and model reports are all welcome. [CONTRIBUTING.md](CONTRIBUTING.md) gets you from clone to pull request, and you can develop everything without an API key.

If AIVA is useful to you, a star helps other people find it.

## License

[MIT](LICENSE) © 7XLabs
