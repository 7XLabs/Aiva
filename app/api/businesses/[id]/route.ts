import { NextRequest, NextResponse } from "next/server";
import { getBusiness, updateBusiness } from "@/lib/db";
import { InvalidBusiness, parseBusiness } from "@/lib/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const business = await getBusiness((await params).id);
  if (!business) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  return NextResponse.json(business);
}

// Live knowledge editing: changes take effect on the very next call.
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const existing = await getBusiness((await params).id);
  if (!existing) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  try {
    const changes = await req.json();
    return NextResponse.json(
      await updateBusiness(parseBusiness({ ...existing, ...changes }, existing.id))
    );
  } catch (err) {
    if (err instanceof InvalidBusiness || err instanceof SyntaxError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}
