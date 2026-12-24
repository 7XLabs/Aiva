import { NextRequest, NextResponse } from "next/server";
import { aiErrorResponse } from "@/lib/apiErrors";
import { generateDigest } from "@/lib/digest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// AI business report: aggregate reasoning across every call.
export async function POST(req: NextRequest) {
  try {
    const businessId = req.nextUrl.searchParams.get("businessId") ?? undefined;
    return NextResponse.json(await generateDigest(businessId));
  } catch (err) {
    return aiErrorResponse(err, "Report generation failed — please try again.");
  }
}
