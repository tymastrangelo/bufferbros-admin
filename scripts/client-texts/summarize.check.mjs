// Runnable check for the proactive-ask selection: `node scripts/client-texts/summarize.check.mjs`
// Pins when a client with no new texts still gets a drafted review or rebook text.
import assert from "node:assert";
import { money, offerPush, proactiveGoal, pushLine, schedule, standing } from "./summarize.mjs";

const T = "2026-10-20";
const base = { archived: false, outreach_status: "active", resume_on: null, last_contacted_on: null, review_asked_on: null, review_left_on: null };
const g = (c, o) => proactiveGoal({ ...base, ...c }, { today: T, hasNextVisit: false, lastDetail: "2026-08-01", ...o });

// Review: detailed, never reviewed, never asked. Wins over rebook so the one-time ask goes first.
assert.equal(g({}), "review");
// Review suppressed once they've left one; falls through to rebook.
assert.equal(g({ review_left_on: "2026-07-01" }), "rebook");
// Asked recently (<30d) and already booked: nothing to send.
assert.equal(g({ review_asked_on: "2026-10-10" }, { hasNextVisit: true }), null);
// Asked over a month ago: a gentle re-ask is allowed (rebook off here via a booking).
assert.equal(g({ review_asked_on: "2026-09-01" }, { hasNextVisit: true }), "review");
// A next-day review reminder already covers them (created on detail completion): don't also draft one.
assert.equal(g({}, { hasOpenReviewReminder: true, hasNextVisit: true }), null);

// Rebook needs: no booking, active, a past detail >=30d, not contacted in the last 30d.
assert.equal(g({ review_left_on: "2026-07-01" }), "rebook");
assert.equal(g({ review_left_on: "2026-07-01" }, { hasNextVisit: true }), null); // booked
assert.equal(g({ review_left_on: "2026-07-01", last_contacted_on: "2026-10-15" }), null); // texted 5d ago
assert.equal(g({ review_left_on: "2026-07-01" }, { lastDetail: "2026-10-10" }), null); // detailed 10d ago, too soon
assert.equal(g({ review_left_on: "2026-07-01", last_contacted_on: "2026-08-01" }, { lastDetail: null }), "rebook"); // never detailed but texted long ago, gone quiet
assert.equal(g({ review_left_on: "2026-07-01", resume_on: "2026-12-01" }), null); // snoozed until December

// Seasonal/snoozed: wait for their date (even if otherwise review-due), then surface as a check-in.
assert.equal(g({ resume_on: "2026-11-01" }), null); // snoozed until Nov, nothing goes out
assert.equal(g({ review_left_on: "2026-07-01", outreach_status: "seasonal", resume_on: "2026-10-01" }), "check_in"); // date arrived

// Never-detailed and do-not-contact are always out.
assert.equal(g({}, { lastDetail: null }), null);
assert.equal(g({ outreach_status: "do_not_contact" }), null);
assert.equal(g({ archived: true }), null);

// Schedule block: booked visits read as weekday + time + who, a plan states its rhythm and the next
// date after what's booked (anchored to the start week — biweekly from Nov 10 → Nov 24 after Nov 10).
const workerName = new Map([["g", "Gabe"]]);
const plan = { id: "p", cadence: "biweekly", interval_days: null, status: "active", per_visit_price: 257, preferred_dow: 2, preferred_min: 585, duration_min: 330, employee_id: "g", starts_on: "2026-11-10", ends_on: null, billing_note: null };
const booked = { date: "2026-11-10", start_min: 585, duration_min: 330, status: "scheduled", service_name: "The Standard Detail", size_label: "SUV + Truck", price: 257, address: null, employee_id: "g", plan_id: "p" };
let sched = schedule({ today: "2026-11-01", appts: [booked], plans: [plan], workerName });
assert.match(sched, /booked: Tuesday, Nov 10 at 9:45 AM \(330 min, The Standard Detail for SUV \+ Truck, \$257, Gabe doing it, plan visit\)/);
assert.match(sched, /every 2 weeks on Tuesdays at 9:45 AM, \$257 per visit, Gabe does it/);
assert.match(sched, /next plan date is Tuesday, Nov 24/);
// Nothing materialized yet: the plan's first date comes from its start week, not from today.
sched = schedule({ today: "2026-11-01", appts: [], plans: [plan], workerName });
assert.match(sched, /^nothing booked on the calendar\. active plan/);
assert.match(sched, /next plan date is Tuesday, Nov 10/);
// Money: prepaid credit vs owed, and how they usually pay.
assert.match(money({ ledger: [{ kind: "payment", amount: 500, method: "zelle", occurred_on: "2026-10-01" }, { kind: "charge", amount: -257, method: null, occurred_on: "2026-10-05" }] }), /^\$243 credit on account \(prepaid\); last payment \$500 by zelle on 2026-10-01; usually pays by zelle$/);
assert.match(money({ ledger: [{ kind: "charge", amount: -60, method: null, occurred_on: "2026-10-05" }] }), /^owes \$60; no payments on record$/);
assert.equal(money({ ledger: [] }), "balance even; no payments on record");
// An unpaid visit is named, so a draft can say "we'll grab it next visit" about the right day.
assert.match(money({ ledger: [{ kind: "charge", amount: -145, method: null, occurred_on: "2026-11-24", appointment_id: "a" }, { kind: "charge", amount: -250, method: null, occurred_on: "2026-11-10", appointment_id: "b" }, { kind: "payment", amount: 250, method: "cash", occurred_on: "2026-11-10", appointment_id: "b" }] }), /^owes \$145 \(not yet collected for the visit on 2026-11-24\); last payment \$250 by cash/);

// Standing: a contact with no finished job is a prospect (Tom Eiseman, quoted only, got a review
// ask), and unanswered texts are counted so a third identical nudge doesn't go out.
const msg = (from_me, d) => ({ from_me, sent_at: `${d}T16:00:00Z` });
assert.match(standing({ appts: [], ledger: [], thread: [] }), /^prospect: no completed detail, no payment and nothing booked in the CRM\. .*; no texts with them at all$/);
assert.match(standing({ appts: [{ status: "cancelled", date: "2026-10-01" }], ledger: [], thread: [msg(true, "2026-10-20"), msg(true, "2026-07-01")] }), /^prospect: .*Tyler's last 2 texts got no reply \(latest 2026-10-20\); they have never texted back$/);
assert.match(standing({ appts: [{ status: "scheduled", date: "2026-12-05" }], ledger: [], thread: [msg(false, "2026-11-30")] }), /^new customer: a first visit is booked, none completed yet; they texted last \(2026-11-30\)$/);
assert.match(standing({ appts: [{ status: "completed", date: "2026-11-15" }, { status: "completed", date: "2026-08-01" }], ledger: [], thread: [msg(true, "2026-11-16"), msg(false, "2026-11-15")] }), /^customer: 2 completed details in the CRM \(first 2026-08-01, last 2026-11-15\); Tyler's last 1 text got no reply \(latest 2026-11-16\)$/);

// Current push: only live with words and an end date that hasn't passed; terms pass through verbatim.
const pushSet = { push_brief: "Give $20, get $20.\nBook by Dec 31.", push_ends_on: "2026-12-31", referral_credit: "20" };
assert.equal(pushLine(pushSet, "2026-12-31"), "Current push (Tyler's words; runs through Thursday, Dec 31, 2026-12-31; referral credit is $20 each): Give $20, get $20. / Book by Dec 31.");
assert.equal(pushLine(pushSet, "2027-01-01"), null); // ended
assert.equal(pushLine({ ...pushSet, push_ends_on: "" }, "2026-12-01"), null); // no end date = off
assert.equal(pushLine({ ...pushSet, push_brief: "  " }, "2026-12-01"), null); // nothing to push

// The live offer feeds the push: tokens filled, end date and edit time carried, nothing when no brief.
const off = { push_brief: "Plan offer: {pct}% off the first detail by {ends}.", ends_on: "2026-12-31", plan_discount_pct: 20, updated_at: "2026-12-02T17:00:00Z" };
assert.deepEqual(offerPush(off, "10"), { push_brief: "Plan offer: 20% off the first detail by Dec 31.", push_ends_on: "2026-12-31", push_set_at: "2026-12-02T17:00:00Z" });
assert.equal(offerPush({ ...off, plan_discount_pct: null }, "10").push_brief, "Plan offer: 10% off the first detail by Dec 31.");
assert.deepEqual(offerPush(undefined), {});
assert.deepEqual(offerPush({ ...off, push_brief: " " }), {});

console.log("summarize.check.mjs ok");
