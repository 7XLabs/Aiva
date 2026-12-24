// Understands opening hours the way owners write them:
//   "Mon–Sat 9:00–18:00"            "Daily 11am–3pm, 6pm–11pm"
//   "Mon-Fri 9-5, Sat 10:00-14:00"  "Front desk 24/7"  "Fri 18:00–02:00"

export interface Window {
  open: number; // minutes since midnight
  close: number; // up to 1440 — hours past midnight belong to the same evening
}

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const ALL = [0, 1, 2, 3, 4, 5, 6];
const DEFAULT_WINDOW: Window = { open: 9 * 60, close: 18 * 60 };

const DAY =
  "\\b(?:sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?)s?\\b";
const DASH = "\\s*(?:[–—-]|to|until|till)\\s*";
const TIME = "(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm|a\\.m\\.|p\\.m\\.)?";
const TOKEN = new RegExp(
  [
    `(?<from>${DAY})\\.?${DASH}(?<to>${DAY})`,
    `(?<group>daily|every\\s?day|weekdays|weekends)`,
    `(?<day>${DAY})`,
    `(?<time>${TIME}${DASH}${TIME})`,
    `(?<closed>closed)`,
  ].join("|"),
  "gi"
);

const dayIndex = (name: string) => DAYS.indexOf(name.slice(0, 3).toLowerCase());

function dayRange(from: number, to: number): number[] {
  const out = [from];
  for (let d = from; d !== to; ) out.push((d = (d + 1) % 7));
  return out;
}

function parseTimeRange(text: string): Window | null {
  const m = new RegExp(`^${TIME}${DASH}${TIME}$`, "i").exec(text.trim());
  if (!m) return null;
  const meridiem = (s?: string) => s?.[0]?.toLowerCase();
  const at = (h: string, min: string | undefined, ap: string | undefined) => {
    let hour = Number(h);
    if (ap === "p" && hour < 12) hour += 12;
    if (ap === "a" && hour === 12) hour = 0;
    return hour * 60 + Number(min ?? 0);
  };
  const [, h1, m1, ap1, h2, m2, ap2] = m;
  let open = at(h1, m1, meridiem(ap1));
  let close = at(h2, m2, meridiem(ap2));
  // "9-5" and "9–5pm" both mean nine in the morning to five in the evening.
  if (!ap1 && !ap2 && !m1 && !m2 && close <= open && close < 12 * 60) close += 12 * 60;
  // "1–5pm" means one in the afternoon.
  if (!ap1 && meridiem(ap2) === "p" && open < 6 * 60) open += 12 * 60;
  if (open > 1440 || close > 1440) return null;
  if (close <= open) close = 1440; // runs past midnight
  return { open, close };
}

const cache = new Map<string, Window[][]>();

// Opening windows for each weekday (index 0 = Sunday); empty means closed.
export function weeklyHours(hours: string): Window[][] {
  const hit = cache.get(hours);
  if (hit) return hit;

  const week: Window[][] = ALL.map(() => []);
  if (/24\s*\/\s*7|24x7|24\s*hours/i.test(hours)) {
    return ALL.map(() => [{ open: 0, close: 1440 }]);
  }

  let days: number[] = [];
  let sawTime = false; // a time already used the current day group
  let anyTime = false;
  let pendingClosed = false; // "closed Sunday" (as opposed to "Sunday closed")
  const mentioned = new Set<number>();
  const closed = new Set<number>();

  const addDays = (list: number[]) => {
    if (pendingClosed) {
      list.forEach((d) => closed.add(d));
      return;
    }
    if (sawTime) {
      days = [];
      sawTime = false;
    }
    days.push(...list);
    list.forEach((d) => mentioned.add(d));
  };

  for (const { groups } of hours.matchAll(TOKEN)) {
    const g = groups!;
    if (g.from) addDays(dayRange(dayIndex(g.from), dayIndex(g.to)));
    else if (g.day) addDays([dayIndex(g.day)]);
    else if (g.group) {
      const word = g.group.toLowerCase();
      addDays(word === "weekdays" ? [1, 2, 3, 4, 5] : word === "weekends" ? [0, 6] : ALL);
    } else if (g.time) {
      const window = parseTimeRange(g.time);
      if (!window) continue;
      pendingClosed = false;
      anyTime = sawTime = true;
      for (const d of days.length ? days : ALL) week[d].push(window);
    } else if (g.closed) {
      if (days.length && !sawTime) {
        days.forEach((d) => closed.add(d));
        days = [];
      } else pendingClosed = true;
    }
  }

  if (!anyTime) {
    for (const d of mentioned.size ? mentioned : ALL) week[d] = [DEFAULT_WINDOW];
  }
  closed.forEach((d) => (week[d] = []));
  if (cache.size > 500) cache.clear();
  cache.set(hours, week);
  return week;
}
