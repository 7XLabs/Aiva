// Work that should outlive the response: confirmations, webhooks, post-call
// analysis. On serverless hosts a bare floating promise is frozen the moment
// the response is sent, so we hand it to Next's after() when we can.
import { after } from "next/server";

export function inBackground(task: () => Promise<unknown>): void {
  const run = () =>
    task().then(
      () => {},
      (err) => console.error("[background]", err)
    );
  try {
    after(run);
  } catch {
    void run(); // outside a request (voice server, scripts, tests)
  }
}
