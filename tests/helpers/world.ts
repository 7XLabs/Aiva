// A private, in-memory AIVA for one test file: nothing touches data/.
import { mkdtempSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { setBrain } from "../../lib/llm";
import { createDemoBrain } from "../../lib/llm/demo";
import { setStore } from "../../lib/store";
import { createFileStore } from "../../lib/store/file";
import { addDays } from "../../lib/recurrence";
import { localDateString } from "../../lib/slots";

export function freshWorld() {
  setStore(createFileStore(join(mkdtempSync(join(tmpdir(), "aiva-")), "store.json")));
  setBrain(createDemoBrain());
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// The next such weekday, at least two days out so opening hours never matter.
export function nextWeekday(day: (typeof DAYS)[number]): string {
  let date = addDays(localDateString(new Date()), 2);
  while (DAYS[new Date(`${date}T12:00:00Z`).getUTCDay()] !== day) date = addDays(date, 1);
  return date;
}
