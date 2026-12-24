import { NextRequest, NextResponse } from "next/server";
import { isAuthorized, isSigned } from "@/lib/auth";
import { getAppointments, getBusiness } from "@/lib/db";
import { appointmentsToIcs } from "@/lib/ics";
import { addDays } from "@/lib/recurrence";
import { localDateString } from "@/lib/slots";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Subscribe to this in Google, Apple or Outlook calendar and every booking
// AIVA takes shows up there. Calendar apps can't sign in, so the link itself
// carries a signature.
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ businessId: string }> }
) {
  const { businessId } = await params;
  if (!isAuthorized(req) && !isSigned("calendar", businessId, req.nextUrl.searchParams.get("key"))) {
    return new NextResponse("This calendar link isn't valid.", { status: 401 });
  }
  const business = await getBusiness(businessId);
  if (!business) return new NextResponse("not found", { status: 404 });

  const since = addDays(localDateString(new Date(), business), -30);
  const appointments = (await getAppointments(businessId)).filter(
    (a) => a.status !== "cancelled" && a.date >= since
  );
  return new NextResponse(appointmentsToIcs(appointments, business), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Cache-Control": "private, max-age=300",
    },
  });
}
