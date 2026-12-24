// Runs the Postgres store against a real Postgres (PGlite, in-process).
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { executeTool } from "../lib/agent/tools";
import { addAppointment, cancelAndPromoteWaitlist, getAppointments, getBusiness, getBusinesses, setAppointmentStatus } from "../lib/db";
import { setStore } from "../lib/store";
import { createPostgresStore, type PoolLike } from "../lib/store/postgres";
import { nextWeekday } from "./helpers/world";

// PGlite has one connection; a queue makes it look like a pool of one.
function poolOf(db: PGlite): PoolLike {
  let last: Promise<unknown> = Promise.resolve();
  const run = async (sql: string, params?: unknown[]) => {
    if (params?.length) return db.query(sql, params);
    const results = await db.exec(sql);
    return results.at(-1) ?? { rows: [] };
  };
  const connect = async () => {
    let release!: () => void;
    const mine = new Promise<void>((r) => (release = r));
    const before = last;
    last = last.then(() => mine);
    await before;
    return { query: run, release };
  };
  return {
    connect,
    query: async (sql: string, params?: unknown[]) => {
      const c = await connect();
      try {
        return await c.query(sql, params);
      } finally {
        c.release();
      }
    },
  } as unknown as PoolLike;
}

const db = new PGlite();
before(() => setStore(createPostgresStore(async () => poolOf(db))));

test("first start creates the table and the sample businesses", async () => {
  assert.equal((await getBusinesses()).length, 4);
  assert.equal((await getBusiness("biz_clinic"))!.name, "Sunrise Family Clinic");
});

test("records survive a restart and are filtered by business", async () => {
  await addAppointment({
    id: "appt_1", businessId: "biz_salon", customerName: "Zoë O'Neil", customerPhone: "+15550100001",
    serviceId: "svc_cut", serviceName: "Haircut", date: "2030-01-02", time: "10:00",
    status: "confirmed", createdAt: new Date().toISOString(),
  });
  setStore(createPostgresStore(async () => poolOf(db)));
  assert.equal((await getAppointments("biz_salon"))[0].customerName, "Zoë O'Neil");
  assert.equal((await getAppointments("biz_clinic")).length, 0);
  assert.equal((await setAppointmentStatus("appt_1", "completed"))!.status, "completed");
});

test("of ten callers racing for one slot, exactly one gets it", async () => {
  const clinic = (await getBusiness("biz_clinic"))!;
  const date = nextWeekday("Tuesday");
  const results = await Promise.all(
    Array.from({ length: 10 }, (_, i) =>
      executeTool(clinic, "book_appointment", {
        customer_name: `Caller ${i}`, customer_phone: `+1555010${3000 + i}`,
        service_name: "Dental Checkup", date, time: "10:00",
      })
    )
  );
  assert.equal(results.filter((r) => !r.isError).length, 1);
  const booked = await getAppointments("biz_clinic");
  assert.equal(booked.length, 1);
  assert.equal((await cancelAndPromoteWaitlist(booked[0].id)).appt!.status, "cancelled");
});
