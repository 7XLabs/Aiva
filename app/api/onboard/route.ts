import { NextRequest, NextResponse } from "next/server";
import { aiErrorResponse } from "@/lib/apiErrors";
import { addBusiness, newId } from "@/lib/db";
import { generateBusiness } from "@/lib/onboard";
import { clientKey, rateLimit } from "@/lib/rateLimit";
import { getTemplate, listTemplates } from "@/lib/templates";
import { parseBusiness } from "@/lib/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  return NextResponse.json(listTemplates());
}

// A template id or a description in, a ready-to-call AI receptionist out.
export async function POST(req: NextRequest) {
  const { description, template } = (await req.json().catch(() => ({}))) as {
    description?: string;
    template?: string;
  };

  if (template) {
    const found = getTemplate(template);
    if (!found) return NextResponse.json({ error: "Unknown template" }, { status: 404 });
    return NextResponse.json(await addBusiness(parseBusiness(found, newId("biz"))));
  }

  if (typeof description !== "string" || description.trim().length < 20) {
    return NextResponse.json(
      { error: "Please describe your business in a few sentences." },
      { status: 400 }
    );
  }
  // Generation is expensive — 5 per 10 minutes per IP.
  const rl = rateLimit(clientKey(req, "onboard"), 5, 600_000);
  if (!rl.ok) {
    return NextResponse.json(
      { error: `Too many generations — try again in ${rl.retryAfterSec}s.` },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }
  try {
    const business = await generateBusiness(description.trim().slice(0, 8000));
    return NextResponse.json(await addBusiness(business));
  } catch (err) {
    return aiErrorResponse(err, "Generation failed — please try again.");
  }
}
