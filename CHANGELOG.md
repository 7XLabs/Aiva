# Changelog

## 0.4.0

### Breaking
- In production, the dashboard and its API are closed until `DASHBOARD_TOKEN` is set. `AIVA_OPEN_DASHBOARD=true` opens them on purpose.
- `/api/reminders/run` needs `CRON_SECRET` or the dashboard token.
- `callId` in `/api/chat` must be `web_` plus 8 to 64 characters.
- Node.js 22 or newer.

### New
- **Works without an API key**: a scripted receptionist books, orders and cancels for real, in English
- **Any model**: Claude, or everything with an OpenAI-compatible API, including local models through Ollama
- **Realtime voice** over Twilio ConversationRelay: speaks while the model writes, and callers can interrupt
- **Website chat widget** in one line of HTML
- **SMS and WhatsApp conversations** with the same receptionist
- **Calendar feed** for Google, Apple and Outlook calendar
- **Postgres** storage, safe with several instances
- **Eight templates** to start from, and a general business type for everything that isn't a clinic, salon, restaurant or hotel
- Time zone and currency per business
- A live view of every tool call on the demo page
- Docker, Docker Compose and Render

### Fixed
- `npm install` failed on a fresh clone
- Two callers could book the same slot at the same moment
- Opening hours with breaks, several ranges or overnight times were misread
- "Today" was wrong for businesses far from UTC (thanks @no-hup)
- Customer data was readable without signing in when no token was set
- A stranger who knew a phone number could ask about its bookings
- Exported CSV files can no longer run formulas

### Changed
- Next.js 16, React 19, TypeScript 7, current Anthropic and Twilio SDKs
- Claude Opus 5.6 is the default model
- `npm run eval` judges ten conversations by their outcome and works with any model
- The invented testimonials are gone from the landing page

## 0.3.0

### Fully open source
- Removed all pricing — MIT, self-hosted, no paid tiers

### Agent
- Closed-day & holiday awareness; live open/now detection changes behavior after hours
- Duration-aware conflict checks (a 90-min service blocks neighboring slots)
- Recurring/standing appointments (weekly/biweekly, next 4 occurrences)
- Repeat no-show detection surfaces to the agent
- Per-vertical announcement + custom greeting broadcasting

### Platform
- Outbound webhooks (Zapier/n8n/backends) with HMAC signing + docs
- Two-way SMS (CANCEL keyword, replies → staff tasks); order-ready + order-confirmation texts
- Emergency broadcast to today's/tomorrow's customers
- AI FAQ-gap mining from unresolved calls
- Business config export/import (JSON)
- Optional dashboard token auth (middleware)
- Demo seeder, config doctor, live agent eval harness

### Dashboard & UI
- Light/dark theme toggle; command palette (⌘K); mobile nav
- Call-volume heatmap; needs-attention alerts; transcript search; staff notes
- No-show/reschedule controls; standing-booking markers; live task badge

## 0.2.0

### Agent intelligence
- Caller memory: returning customers recognized by number, greeted by name in their language
- Self-service: callers can look up, cancel and reschedule their own bookings
- Waitlist with automatic SMS notification when a cancellation frees a slot
- `set_language` tool — Twilio voice + speech locale follow mid-call language switches
- Server-side guardrails: double-booking race fixed, menu validation, opening-hours and past-date rejection
- Hardened agent loop: API-failure fallback to human transfer, history windowing
- Vertical playbooks: clinic/salon/restaurant/hotel-specific phone etiquette
- Post-call analysis now tracks intent and resolution; idempotent against double triggers
- Cross-call AI business reports (digest)

### Platform
- Twilio webhook signature validation; call-status callback finalizes silent hangups
- Rate limiting on public AI endpoints; health endpoint
- SMS reminder engine dedup; localized booking confirmations (8 languages)
- `.ics` calendar downloads; CSV exports; business filter across the dashboard
- Unit test suite (slots, TwiML, languages, ICS, rate limiter, SMS templates) + CI

### UI
- Full design overhaul: Fraunces display serif, animated hero with live call simulation,
  scroll reveals, glass navbar, pricing/testimonials/FAQ, phone-frame demo

## 0.1.0

- Initial release: Twilio voice pipeline, Claude agent with booking/orders/FAQ tools,
  multilingual TTS, web demo, dashboard, AI self-onboarding, post-call intelligence
