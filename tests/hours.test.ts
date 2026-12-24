import { test } from "node:test";
import assert from "node:assert/strict";
import { weeklyHours } from "../lib/hours";

// Readable form: "sun" → "9-18", several windows joined with "+".
const show = (hours: string) =>
  weeklyHours(hours).map((ws) => ws.map((w) => `${w.open / 60}-${w.close / 60}`).join("+"));

test("different hours on different days", () => {
  assert.deepEqual(show("Mon–Fri 9:00–18:00, Sat 10:00–14:00"), [
    "", "9-18", "9-18", "9-18", "9-18", "9-18", "10-14",
  ]);
});

test("lunch and dinner service", () => {
  assert.deepEqual(show("Daily 11am–3pm, 6pm–11pm"), Array(7).fill("11-15+18-23"));
});

test("am/pm, bare hours and 'to'", () => {
  assert.equal(show("Monday to Saturday 9am to 7pm")[1], "9-19");
  assert.equal(show("Mon-Fri 9-5")[3], "9-17");
  assert.equal(show("Tue 1–5pm")[2], "13-17");
  assert.equal(show("Wed 12am–12pm")[3], "0-12");
});

test("half hours are exact", () => {
  assert.equal(show("Tue–Sun 10:30–20:30")[2], "10.5-20.5");
});

test("late nights run to midnight instead of flipping the day around", () => {
  assert.equal(show("Fri 18:00–02:00")[5], "18-24");
});

test("explicit day lists", () => {
  assert.deepEqual(show("Mon, Wed, Fri 8:00–12:00"), ["", "8-12", "", "8-12", "", "8-12", ""]);
});

test("closed days, written either way round", () => {
  assert.equal(show("Daily 9:00–17:00, closed Sunday")[0], "");
  assert.equal(show("Mon–Sat 9:00–17:00, Sunday closed")[0], "");
  assert.equal(show("Mon–Sat 9:00–17:00, Sunday closed")[1], "9-17");
});

test("weekdays and weekends", () => {
  assert.deepEqual(show("Weekdays 8:00–20:00, weekends 9:00–13:00"), [
    "9-13", "8-20", "8-20", "8-20", "8-20", "8-20", "9-13",
  ]);
});

test("words that merely start like a day are ignored", () => {
  assert.equal(show("Friendly staff, sunset views 9:00–17:00").every((d) => d === "9-17"), true);
});
