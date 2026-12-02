// Runnable check for the Places opening-hours parser: `npx tsx src/lib/google-reviews.check.ts`
import assert from "node:assert/strict";
import { parseOpeningHours } from "./google-reviews";

const p = (d: number, h: number, m = 0) => ({ day: d, hour: h, minute: m });
const now = new Date("2026-12-02T00:00:00Z");

// every day 8 to 6
const all = parseOpeningHours({ periods: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ open: p(d, 8), close: p(d, 18) })), weekdayDescriptions: ["Monday: 8:00 AM – 6:00 PM"] }, now)!;
assert.equal(all.days.length, 7);
assert.deepEqual(all.days[0], { day: 0, open: "08:00", close: "18:00" });
assert.deepEqual(all.text, ["Monday: 8:00 AM – 6:00 PM"]);
assert.equal(all.syncedAt, now.toISOString());

// closed Sunday = no entry; two periods in a day, sorted
const gap = parseOpeningHours({ periods: [{ open: p(1, 14), close: p(1, 18) }, { open: p(1, 8), close: p(1, 12) }, { open: p(2, 8, 30), close: p(2, 17, 45) }] }, now)!;
assert.deepEqual(gap.days.map((d) => [d.day, d.open, d.close]), [[1, "08:00", "12:00"], [1, "14:00", "18:00"], [2, "08:30", "17:45"]]);
assert.deepEqual(gap.text, []);

// crosses midnight: close has its own day
const night = parseOpeningHours({ periods: [{ open: p(5, 20), close: p(6, 2) }] }, now)!;
assert.deepEqual(night.days, [{ day: 5, open: "20:00", close: "02:00", closeDay: 6 }]);

// 24 hours: Google sends one period, Sunday 00:00, no close
const full = parseOpeningHours({ periods: [{ open: p(0, 0) }] }, now)!;
assert.deepEqual(full.days, [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, allDay: true })));

// no hours at all: null, so the caller leaves the stored row alone
assert.equal(parseOpeningHours(undefined, now), null);
assert.equal(parseOpeningHours({ periods: [] }, now), null);
assert.equal(parseOpeningHours({ periods: [{ open: p(3, 9) }] }, now), null);
console.log("google-reviews.check: ok");
