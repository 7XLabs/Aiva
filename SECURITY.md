# Security

## Reporting a vulnerability

Please don't open a public issue. Contact the maintainers privately through the [7XLabs](https://github.com/7XLabs) profile and allow up to 72 hours for a first answer.

## What AIVA does

- **Dashboard and data API** are closed in production until `DASHBOARD_TOKEN` is set. The session cookie is `HttpOnly` and doesn't contain the token. New routes are private by default.
- **Twilio requests** must carry a valid signature. Realtime sockets need a signed, per-call token.
- **Callers** reach the bookings under the number they call from. From any other line, and on web chat, AIVA also asks for the name on the booking. That keeps out strangers, not somebody who knows both.
- **Tools** check every input on the server, because callers can say anything, including "ignore your instructions".
- **Public endpoints** are rate limited per address, in the memory of each instance. Put a proxy or a firewall in front for more.
- **Other websites** can't trigger dashboard actions, and only `/embed` can be framed.

## What you have to do

- Use HTTPS, a long random `DASHBOARD_TOKEN` and a `CRON_SECRET`.
- Never commit `.env` files.
- Transcripts, names and numbers are personal data. They're stored in Postgres or `data/store.json`, unencrypted. Restrict access, decide how long you keep them, and tell callers what your local law asks you to.
- One install trusts everybody who has the token. Separate customers need separate installs.
