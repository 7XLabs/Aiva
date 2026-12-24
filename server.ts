// AIVA with realtime voice: Next.js plus the websocket Twilio streams calls
// to, on one port. Use it wherever a process can stay up (Docker, a VPS,
// Render, Fly.io, Railway). Serverless hosts run plain `next start`, where
// phone calls use the turn-by-turn webhooks instead.
//   npm run start:realtime      (npm run dev:realtime while developing)
import { createServer } from "http";
import { loadEnvConfig } from "@next/env";
import next from "next";

const dev = process.argv.includes("--dev");
Object.assign(process.env, { NODE_ENV: dev ? "development" : "production" });
loadEnvConfig(process.cwd(), dev);

const port = Number(process.env.PORT) || 3000;
const hostname = process.env.HOST || "0.0.0.0";

async function main() {
  // Tells the voice webhook that the websocket really exists.
  process.env.AIVA_VOICE_SOCKET = "1";
  const app = next({ dev, hostname, port });
  await app.prepare();
  const handle = app.getRequestHandler();
  const nextUpgrade = app.getUpgradeHandler();
  // Loaded late: it reaches into next/server, which only works once Next.js
  // has set up its runtime.
  const { createVoiceUpgrade } = await import("./lib/realtime/attach");
  const voiceUpgrade = createVoiceUpgrade();

  const server = createServer((req, res) => void handle(req, res));
  server.on("upgrade", (req, socket, head) => {
    if (!voiceUpgrade(req, socket, head)) void nextUpgrade(req, socket, head);
  });
  server.listen(port, hostname, () => {
    console.log(`AIVA is listening on http://localhost:${port}`);
    console.log(
      process.env.VOICE_MODE === "realtime"
        ? "Phone calls: realtime voice"
        : "Phone calls: turn by turn (set VOICE_MODE=realtime for streaming voice)"
    );
  });
  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.on(signal, () => {
      server.close(() => process.exit(0));
      setTimeout(() => process.exit(0), 5000).unref();
    });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
