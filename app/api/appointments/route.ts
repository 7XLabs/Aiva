import { NextRequest, NextResponse } from "next/server";
import { cancelAppointment, moveAppointment } from "@/lib/bookings";
import { getAppointment, getBusiness, setAppointmentStatus } from "@/lib/db";
import type { Appointment } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATUSES: Appointment["status"][] = ["confirmed", "cancelled", "completed", "no_show"];

const error = (message: string, status: number) =>
  NextResponse.json({ error: message }, { status });

export async function PATCH(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as {
    id?: string;
    status?: Appointment["status"];
    date?: string;
    time?: string;
  };
  if (!body.id) return error("id required", 400);
  const appt = await getAppointment(body.id);
  const business = appt && (await getBusiness(appt.businessId));
  if (!appt || !business) return error("not found", 404);

  // Staff reschedule. Closed days and after-hours are their call; double
  // bookings and typos are not.
  if (body.date && body.time) {
    const outcome = await moveAppointment(business, appt, body.date, body.time, [
      "closed",
      "hours",
      "past",
    ]);
    return "problem" in outcome ? error(outcome.problem, 409) : NextResponse.json(outcome.moved);
  }

  if (!body.status || !STATUSES.includes(body.status)) return error("valid status required", 400);
  if (body.status === "cancelled") {
    const result = await cancelAppointment(business, appt.id, { tellCustomer: true });
    return result
      ? NextResponse.json({ ...result.appt, waitlistNotified: result.waitlistNotified })
      : error("not found", 404);
  }
  return NextResponse.json(await setAppointmentStatus(appt.id, body.status));
}
