# API

Everything the dashboard does goes through these endpoints.

**Private** endpoints need the dashboard token once `DASHBOARD_TOKEN` is set, and are closed in production until it is:

```bash
curl -H "Authorization: Bearer $DASHBOARD_TOKEN" https://YOUR_DOMAIN/api/dashboard
```

Errors look like `{ "error": "What went wrong" }` with a matching status code.

## Conversations (public)

### `POST /api/chat`

One turn of a conversation. 30 a minute per IP address.

```json
{ "businessId": "biz_clinic", "message": "Book me in tomorrow at 3pm", "callId": "web_1f2e3d4c", "language": "en" }
```

```json
{
  "reply": "Friday at 3 PM is free. What name should I put it under?",
  "events": [],
  "trace": [
    { "tool": "check_availability", "input": { "date": "2026-12-25", "time": "15:00" }, "result": "The slot on 2026-12-25 at 15:00 is available.", "ok": true }
  ],
  "language": "en",
  "interrupted": false
}
```

| Field | |
|---|---|
| `callId` | `web_` plus 8 to 64 letters, digits, `-` or `_`. Choose a random one per conversation. The conversation is stored and appears in the dashboard. |
| `history` | Only without `callId`: earlier turns as `[{ "role": "user" \| "assistant", "content": "…" }]`. Nothing is stored except the bookings and orders it leads to. |
| `events` | What happened, e.g. `appointment_booked`, `order_taken`, `callback_logged`, `transfer_requested`, `call_ended` |

### `POST /api/calls/end`

`{ "callId": "web_1f2e3d4c" }` ends the conversation and returns its analysis: `summary`, `sentiment`, `intent`, `resolved`, `actionItems`, `upsellOpportunity`.

### `GET /api/public/businesses`

Names, types, hours and languages of the businesses, plus which model answers. No customer data.

### `GET /api/health`

What is configured, for uptime checks.

## Called by Twilio (signature checked)

| Endpoint | |
|---|---|
| `POST /api/voice/incoming?businessId=` | A call comes in |
| `POST /api/voice/respond?businessId=` | What the caller said, turn by turn. Set automatically. |
| `POST /api/voice/handoff?businessId=` | A realtime session ended: hang up, transfer or continue. Set automatically. |
| `POST /api/voice/status` | The call is over |
| `POST /api/sms/incoming?businessId=` | SMS and WhatsApp |
| `wss://…/ws/voice` | Realtime calls (ConversationRelay), only with `start:realtime` |

## Data (private)

| Endpoint | |
|---|---|
| `GET /api/dashboard?businessId=` | Calls, appointments and orders |
| `GET /api/metrics` | Counts for monitoring |
| `PATCH /api/appointments` | `{ "id", "status" }` or `{ "id", "date", "time" }` to move it |
| `GET /api/appointments/:id/ics` | One appointment as a calendar file |
| `PATCH /api/orders` | `{ "id", "status" }` |
| `GET`, `PATCH /api/tasks` | Follow-ups for staff |
| `GET /api/waitlist?businessId=` | Who is waiting for a slot |
| `POST /api/calls/note` | `{ "callId", "note" }` |
| `POST /api/broadcast` | `{ "businessId", "message", "scope": "today" \| "tomorrow" \| "both" }` texts everybody with an appointment |
| `POST /api/digest?businessId=` | A written report over all calls |
| `POST /api/faq-suggestions?businessId=` | Questions callers asked that your FAQs don't cover |

## Businesses (private)

| Endpoint | |
|---|---|
| `GET /api/businesses` | All of them |
| `GET`, `PUT /api/businesses/:id` | Read or replace one. Applies to the next call. |
| `GET /api/businesses/:id/links` | Widget snippet, calendar address and webhook URLs |
| `GET /api/businesses/:id/export`, `POST /api/businesses/import` | Move a business between installs |
| `GET /api/onboard` | Available templates |
| `POST /api/onboard` | `{ "template": "dentist" }`, or `{ "description": "…" }` with a model |

## With their own key

| Endpoint | |
|---|---|
| `GET /api/calendar/:businessId?key=` | Calendar feed (iCalendar). The dashboard shows the full address. |
| `GET`, `POST /api/reminders/run` | Texts tomorrow's customers. `Authorization: Bearer $CRON_SECRET` |

Outgoing events are described in [WEBHOOKS.md](WEBHOOKS.md).
