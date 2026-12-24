import { NextResponse } from "next/server";
import { getBusinesses } from "@/lib/db";
import { brainStatus } from "@/lib/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// What the public demo may know: nothing a caller couldn't ask AIVA.
export async function GET() {
  const brain = brainStatus();
  return NextResponse.json({
    brain: { provider: brain.provider, model: brain.model },
    businesses: (await getBusinesses()).map(({ id, name, type, languages, hours }) => ({
      id,
      name,
      type,
      languages,
      hours,
    })),
  });
}
