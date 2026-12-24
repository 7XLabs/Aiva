import { NextRequest, NextResponse } from "next/server";
import { isAuthorized, safeEqual } from "@/lib/auth";
import { endStaleConversations } from "@/lib/conversation";
import { getAppointments, getBusinesses, markAppointmentReminded } from "@/lib/db";
import { addDays } from "@/lib/recurrence";
import { localDateString } from "@/lib/slots";
import { sendSms } from "@/lib/sms";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Daily job: texts every customer with an appointment tomorrow and wraps up
// conversations nobody ended. Vercel Cron calls it with GET and sends
// "Authorization: Bearer $CRON_SECRET"; any other scheduler can do the same.
async function run(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const fromCron = safeEqual(req.headers.get("authorization"), secret && `Bearer ${secret}`);
  if (!fromCron && !isAuthorized(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let matched = 0;
  let sent = 0;
  for (const business of await getBusinesses()) {
    const tomorrow = addDays(localDateString(new Date(), business), 1);
    for (const appt of await getAppointments(business.id)) {
      // Running the job twice must not text anyone twice.
      if (appt.date !== tomorrow || appt.status !== "confirmed" || appt.reminderSentAt) continue;
      matched++;
      const ok = await sendSms(
        appt.customerPhone,
        `Reminder from ${business.name}: your ${appt.serviceName} is tomorrow (${appt.date}) at ${appt.time}. Reply if you need to reschedule.`
      );
      if (ok) {
        await markAppointmentReminded(appt.id);
        sent++;
      }
    }
  }
  return NextResponse.json({ matched, sent, conversationsClosed: await endStaleConversations() });
}

export { run as GET, run as POST };
