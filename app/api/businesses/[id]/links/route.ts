import { NextRequest, NextResponse } from "next/server";
import { sign } from "@/lib/auth";
import { getBusiness } from "@/lib/db";
import { appUrl } from "@/lib/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Everything the owner pastes somewhere else: calendar, website, Twilio.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const business = await getBusiness((await params).id);
  if (!business) return NextResponse.json({ error: "not found" }, { status: 404 });
  const base = appUrl(req);
  const key = sign("calendar", business.id);
  return NextResponse.json({
    calendar: `${base}/api/calendar/${business.id}${key ? `?key=${key}` : ""}`,
    widget: `<script src="${base}/widget.js" data-business="${business.id}" async></script>`,
    voiceWebhook: `${base}/api/voice/incoming?businessId=${business.id}`,
    statusWebhook: `${base}/api/voice/status`,
    messagingWebhook: `${base}/api/sms/incoming?businessId=${business.id}`,
  });
}
