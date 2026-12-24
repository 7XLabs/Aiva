"use client";

import { useEffect, useState } from "react";

const LINKS: [key: string, title: string, help: string][] = [
  ["widget", "Website chat", "Paste before </body> on any page of your site."],
  ["calendar", "Calendar", "Subscribe to this URL in Google, Apple or Outlook calendar. Keep it private."],
  ["voiceWebhook", "Twilio: a call comes in", "Phone number settings → Voice → Webhook, HTTP POST."],
  ["statusWebhook", "Twilio: call status changes", "Same page. Lets AIVA analyze calls after the hang-up."],
  ["messagingWebhook", "Twilio: a message comes in", "For SMS and WhatsApp, HTTP POST."],
];

// Everything that has to be pasted somewhere else to put AIVA to work.
export default function ConnectCard({ businessId }: { businessId: string }) {
  const [links, setLinks] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState("");

  useEffect(() => {
    let active = true;
    fetch(`/api/businesses/${businessId}/links`)
      .then((r) => (r.ok ? r.json() : {}))
      .then((data) => active && setLinks(data))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [businessId]);

  async function copy(key: string) {
    await navigator.clipboard?.writeText(links[key]);
    setCopied(key);
    setTimeout(() => setCopied(""), 1500);
  }

  return (
    <div id="connect" className="card mt-6">
      <h2 className="font-semibold">Connect AIVA</h2>
      <dl className="mt-4 space-y-4">
        {LINKS.map(([key, title, help]) => (
          <div key={key}>
            <dt className="text-sm font-medium">{title}</dt>
            <dd>
              <p className="text-xs text-slate-500">{help}</p>
              <div className="mt-1.5 flex items-center gap-2">
                <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap rounded-lg bg-slate-950 px-3 py-2 text-xs text-brand-300">
                  {links[key] ?? "…"}
                </code>
                <button
                  onClick={() => copy(key)}
                  disabled={!links[key]}
                  className="btn-secondary shrink-0 !px-3 !py-2 text-xs"
                >
                  {copied === key ? "Copied" : "Copy"}
                </button>
              </div>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
