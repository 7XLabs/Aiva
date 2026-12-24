import type { IncomingMessage } from "http";
import type { Duplex } from "stream";
import { WebSocketServer } from "ws";
import { RELAY_PATH, VoiceSession } from "./session";

// Accepts Twilio's websocket on RELAY_PATH. Returns false for any other path,
// so the caller can pass the upgrade on (Next.js uses one for hot reload).
export function createVoiceUpgrade() {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });
  return (req: IncomingMessage, socket: Duplex, head: Buffer): boolean => {
    if (new URL(req.url ?? "/", "http://localhost").pathname !== RELAY_PATH) return false;
    wss.handleUpgrade(req, socket, head, (ws) => {
      const session = new VoiceSession({
        send: (message) => {
          if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
        },
        close: () => ws.close(1008, "unauthorized"),
      });
      const report = (err: unknown) => console.error("[voice]", err);
      ws.on("message", (data) => session.receive(data.toString()).catch(report));
      ws.on("close", () => session.closed().catch(report));
      ws.on("error", report);
    });
    return true;
  };
}
