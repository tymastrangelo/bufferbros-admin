// Runnable check for the offer rules: `npx tsx src/lib/offers.check.ts`
import assert from "node:assert/strict";
import { effectivePlanDiscountPct, fillTokens, isLive, liveOffer, offerStatus, overlappingOffer, validateOffer, type OfferFields } from "./offers";

const today = "2026-12-02";
const o = (id: string, active: boolean, starts_on: string | null, ends_on: string, updated_at = "2026-12-01T00:00:00Z") => ({
  id,
  active,
  starts_on,
  ends_on,
  updated_at,
  name: id,
  plan_discount_pct: null as number | null,
});

// Live: on, inside the dates, both ends inclusive, open start
assert.equal(isLive(o("a", true, null, "2026-12-31"), today), true);
assert.equal(isLive(o("a", true, today, today), today), true, "starts and ends today");
assert.equal(isLive(o("a", true, "2026-12-03", "2026-12-31"), today), false, "starts tomorrow");
assert.equal(isLive(o("a", true, null, "2026-12-01"), today), false, "ended yesterday");
assert.equal(isLive(o("a", false, null, "2026-12-31"), today), false, "off");

// Status words
assert.equal(offerStatus(o("a", true, null, "2026-12-31"), today).label, "Live now");
assert.equal(offerStatus(o("a", true, "2026-12-20", "2026-12-31"), today).label, "Scheduled, starts Dec 20");
assert.equal(offerStatus(o("a", true, null, "2026-11-30"), today).label, "Ended Nov 30");
assert.equal(offerStatus(o("a", false, null, "2026-12-31"), today).label, "Off");

// liveOffer picks the live one; later start wins a tie (mirrors SQL live_offer())
assert.equal(liveOffer([o("off", false, null, "2026-12-31"), o("on", true, null, "2026-12-31")], today)?.id, "on");
assert.equal(liveOffer([o("open", true, null, "2026-12-31"), o("dated", true, "2026-12-01", "2026-12-31")], today)?.id, "dated");
assert.equal(liveOffer([o("old", true, null, "2026-12-31", "2026-11-01"), o("new", true, null, "2026-12-31", "2026-12-01")], today)?.id, "new");
assert.equal(liveOffer([o("future", true, "2027-01-01", "2027-01-31")], today), null);

// Effective discount: the live offer's when set, else the base
assert.equal(effectivePlanDiscountPct({ plan_discount_pct: 20 }, 10), 20);
assert.equal(effectivePlanDiscountPct({ plan_discount_pct: 0 }, 10), 0, "0% is a real override, not 'unset'");
assert.equal(effectivePlanDiscountPct({ plan_discount_pct: null }, 10), 10);
assert.equal(effectivePlanDiscountPct(null, 10), 10);

// Overlap: only active offers, only from today onward
const holiday = o("holiday", true, null, "2026-12-31");
assert.equal(overlappingOffer(o("x", true, "2026-12-20", "2027-01-05"), [holiday], today)?.id, "holiday");
assert.equal(overlappingOffer(o("x", true, "2026-12-31", "2027-01-05"), [holiday], today)?.id, "holiday", "inclusive end day overlaps");
assert.equal(overlappingOffer(o("x", true, "2027-01-01", "2027-01-31"), [holiday], today), null, "starts the day after");
assert.equal(overlappingOffer(o("x", false, "2026-12-20", "2027-01-05"), [holiday], today), null, "an off offer never clashes");
assert.equal(overlappingOffer(o("x", true, "2026-12-20", "2027-01-05"), [{ ...holiday, active: false }], today), null);
assert.equal(overlappingOffer(o("x", true, null, "2027-01-31"), [o("last-year", true, null, "2025-12-31")], today), null, "an ended offer can't clash, even with an open start");
assert.equal(overlappingOffer(o("x", true, null, "2026-12-10"), [o("later", true, "2026-12-11", "2026-12-31")], today), null, "open start runs from today");
assert.equal(overlappingOffer({ ...holiday }, [holiday], today), null, "an offer doesn't clash with itself");

// Tokens
assert.equal(fillTokens("Start a plan by {ends} and your first detail is {pct}% off.", 20, "2026-12-31"), "Start a plan by Dec 31 and your first detail is 20% off.");
assert.equal(fillTokens("{pct}% off, {pct}% off", 15, "2027-01-05"), "15% off, 15% off");
assert.equal(fillTokens(null, 20, "2026-12-31"), "");

// Validation
const ok: OfferFields = {
  name: "Holiday 2026",
  active: true,
  starts_on: null,
  ends_on: "2026-12-31",
  headline: "Ring in the new year with a clean car",
  strip_text: null,
  strip_text_short: null,
  link_href: "/packages#plans",
  plans_note: null,
  popup_on: true,
  popup_body: null,
  popup_button: "Book my first detail",
  plan_discount_pct: 20,
  snow: true,
  pauses_welcome: true,
  push_brief: null,
};
assert.equal(validateOffer(ok), null);
assert.match(validateOffer({ ...ok, ends_on: "" })!, /last day/);
assert.match(validateOffer({ ...ok, starts_on: "2027-01-01" })!, /before the start date/);
assert.match(validateOffer({ ...ok, headline: " " })!, /headline/);
assert.match(validateOffer({ ...ok, link_href: "packages" })!, /Start the link with \//);
assert.match(validateOffer({ ...ok, plan_discount_pct: 101 })!, /between 0 and 100/);
assert.match(validateOffer({ ...ok, plan_discount_pct: Number.NaN })!, /between 0 and 100/);
assert.equal(validateOffer({ ...ok, plan_discount_pct: null }), null, "blank keeps the base");
assert.match(validateOffer({ ...ok, popup_button: "" })!, /button label/);
assert.equal(validateOffer({ ...ok, popup_on: false, popup_button: "" }), null);

console.log("offers.check: ok");
