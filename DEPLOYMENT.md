# Deploying AIVA

`npm run doctor` tells you at any point what is configured and what is missing. All settings are explained in [.env.example](.env.example).

## Choose a host

| | Turn-by-turn calls | Realtime calls | Storage |
|---|---|---|---|
| **Docker or a VPS** | yes | yes | Postgres or JSON file |
| **Render, Railway, Fly.io** | yes | yes | Postgres |
| **Vercel** and other serverless hosts | yes | no | Postgres (required) |

Realtime calls need a process that stays up, because Twilio keeps a websocket open for the whole call.

### Docker Compose

```bash
cp .env.example .env     # fill in what you have
docker compose up -d
```

This starts AIVA and Postgres on <http://localhost:3000>, reachable from that machine only. Before you put it on the internet:

1. Place a reverse proxy with HTTPS (Caddy, nginx, Traefik) in front. It has to pass websockets on for realtime calls.
2. In `.env`, set `APP_URL`, `DASHBOARD_TOKEN`, `POSTGRES_PASSWORD` and `AIVA_OPEN_DASHBOARD=false`. Choose the database password before the first start: Postgres keeps the one it was created with.

### Render

The button in the README reads [render.yaml](render.yaml) and creates the service, a Postgres database and a dashboard token. You'll find the token under *Environment*. Both the service and the database are paid plans there.

### Vercel

Create a Postgres database (Neon and Supabase both work), then set `DATABASE_URL` and `DASHBOARD_TOKEN`. Use the pooled connection string if your provider has one. Without a database, everything is lost whenever Vercel starts a new instance.

`vercel.json` runs the reminders once a day. Set `CRON_SECRET` so nobody else can.

### Any server with Node.js 22

```bash
npm ci
npm run build
npm start                 # or: npm run start:realtime
```

`HOST` and `PORT` apply to `start:realtime`.

## Lock the dashboard

In production, the dashboard and its API stay closed until `DASHBOARD_TOKEN` is set. Sign in at `/login`. Scripts can send the token as `Authorization: Bearer …`.

On a private network you may prefer `AIVA_OPEN_DASHBOARD=true`. Everybody who can reach the address can then read your customers' data.

## Connect Twilio

1. Buy a number with voice, and SMS if you want texts, in the [Twilio Console](https://console.twilio.com).
2. Set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER` and `APP_URL`, and restart.
3. Open **Dashboard → Knowledge → Connect AIVA** and copy the addresses into the number's settings:

| Twilio setting | Address |
|---|---|
| Voice, *A call comes in* | `https://YOUR_DOMAIN/api/voice/incoming?businessId=biz_clinic` |
| Voice, *Call status changes* | `https://YOUR_DOMAIN/api/voice/status` |
| Messaging, *A message comes in* | `https://YOUR_DOMAIN/api/sms/incoming?businessId=biz_clinic` |

All of them use `HTTP POST`. Each business can have its own number: change the `businessId`.

AIVA checks Twilio's signature on every request. If calls fail with a 403, `APP_URL` is usually not exactly the address you gave Twilio.

### Realtime voice

Set `VOICE_MODE=realtime` and start with `npm run start:realtime` (the Docker image always does). Twilio asks you to accept its terms for AI features in the Console before ConversationRelay works. If the session can't start, the call continues turn by turn.

Callers can press 0 at any time to reach a person.

### WhatsApp

Point the *When a message comes in* setting of your WhatsApp sender, or of the Twilio Sandbox, to the messaging address above.

### Texting CANCEL

A customer can text CANCEL to cancel their next appointment. On US and Canadian numbers, Twilio treats CANCEL as an opt-out word by default and then blocks further texts to that customer. To use it for appointments, put the number in a Messaging Service and take CANCEL off the list under *Advanced Opt-Out*.

## Reminders

`/api/reminders/run` texts everybody with an appointment tomorrow, once per appointment. Call it daily:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://YOUR_DOMAIN/api/reminders/run
```

## The website widget

```html
<script src="https://YOUR_DOMAIN/widget.js" data-business="biz_salon" async></script>
```

| Attribute | Default | |
|---|---|---|
| `data-business` | | Which business answers. Required. |
| `data-color` | `#4f46e5` | Color of the button |
| `data-label` | `Chat with us` | Text for screen readers and the tooltip |
| `data-position` | `right` | `left` or `right` |

By default any site may show it. `EMBED_ALLOWED_ORIGINS=https://www.example.com` limits that to yours.

## Testing calls on your own machine

Twilio needs a public address, so open a tunnel and use its URL as `APP_URL`:

```bash
npx ngrok http 3000
```
