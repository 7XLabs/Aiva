import { NextRequest, NextResponse } from "next/server";
import { addBusiness, newId } from "@/lib/db";
import { InvalidBusiness, parseBusiness } from "@/lib/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Imports a previously exported business config (gets a fresh id).
export async function POST(req: NextRequest) {
  try {
    const raw = await req.json();
    return NextResponse.json(await addBusiness(parseBusiness(raw, newId("biz"))));
  } catch (err) {
    if (err instanceof InvalidBusiness || err instanceof SyntaxError) {
      const error = err instanceof SyntaxError ? "That file isn't valid JSON." : err.message;
      return NextResponse.json({ error }, { status: 400 });
    }
    throw err;
  }
}
