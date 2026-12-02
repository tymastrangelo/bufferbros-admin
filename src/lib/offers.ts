// Seasonal offers (migration 0049): pure rules shared by the Offers screen, the server actions,
// getCatalog() and offers.check.ts. Dates are New York `YYYY-MM-DD` strings (src/lib/time.ts), so
// string comparison is date comparison. Keep isLive/liveOffer in step with SQL live_offer().
import { atNoonUTC } from "./time";

export interface Offer {
  id: string;
  created_at: string;
  updated_at: string;
  name: string;
  active: boolean;
  starts_on: string | null;
  ends_on: string;
  headline: string;
  strip_text: string | null;
  strip_text_short: string | null;
  link_href: string;
  plans_note: string | null;
  popup_on: boolean;
  popup_body: string | null;
  popup_button: string | null;
  plan_discount_pct: number | null;
  snow: boolean;
  pauses_welcome: boolean;
  push_brief: string | null;
}

/** numeric can arrive as a string; everything else is already the right shape. */
export const normalizeOffer = (o: Offer): Offer => ({
  ...o,
  plan_discount_pct: o.plan_discount_pct == null ? null : Number(o.plan_discount_pct),
});

/** "Dec 31" — what {ends} becomes. */
export function fmtMonthDay(ymd: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" }).format(atNoonUTC(ymd));
}

/** Live = on, and today is inside starts_on (or open) .. ends_on, both inclusive. */
export function isLive(o: Pick<Offer, "active" | "starts_on" | "ends_on">, today: string): boolean {
  return o.active && (!o.starts_on || o.starts_on <= today) && o.ends_on >= today;
}

/** The one live offer; same tie-break as SQL live_offer() should two ever slip through. */
export function liveOffer<T extends Pick<Offer, "active" | "starts_on" | "ends_on" | "updated_at">>(offers: T[], today: string): T | null {
  return (
    offers
      .filter((o) => isLive(o, today))
      .sort((a, b) => (b.starts_on ?? "").localeCompare(a.starts_on ?? "") || b.updated_at.localeCompare(a.updated_at))[0] ?? null
  );
}

/** A plan's first-detail discount right now: the live offer's when it sets one, else the base setting. */
export function effectivePlanDiscountPct(live: Pick<Offer, "plan_discount_pct"> | null, basePct: number): number {
  return live?.plan_discount_pct ?? basePct;
}

export type OfferStatus = "live" | "scheduled" | "ended" | "off";

export function offerStatus(o: Pick<Offer, "active" | "starts_on" | "ends_on">, today: string): { status: OfferStatus; label: string } {
  if (o.ends_on < today) return { status: "ended", label: `Ended ${fmtMonthDay(o.ends_on)}` };
  if (!o.active) return { status: "off", label: "Off" };
  if (o.starts_on && o.starts_on > today) return { status: "scheduled", label: `Scheduled, starts ${fmtMonthDay(o.starts_on)}` };
  return { status: "live", label: "Live now" };
}

/**
 * The active offer whose run overlaps this one's, or null. Only today onward counts: a start in the
 * past (or none) runs from today, and an offer that already ended can't clash with anything.
 */
export function overlappingOffer<T extends Pick<Offer, "id" | "active" | "starts_on" | "ends_on">>(
  candidate: Pick<Offer, "active" | "starts_on" | "ends_on"> & { id?: string | null },
  others: T[],
  today: string
): T | null {
  if (!candidate.active || candidate.ends_on < today) return null;
  const from = (o: { starts_on: string | null }) => (o.starts_on && o.starts_on > today ? o.starts_on : today);
  return (
    others.find(
      (o) => o.id !== candidate.id && o.active && o.ends_on >= today && from(o) <= candidate.ends_on && from(candidate) <= o.ends_on
    ) ?? null
  );
}

export function overlapError(other: Pick<Offer, "name" | "starts_on" | "ends_on">, today: string): string {
  const when = other.starts_on && other.starts_on > today ? `${fmtMonthDay(other.starts_on)} to ${fmtMonthDay(other.ends_on)}` : `now through ${fmtMonthDay(other.ends_on)}`;
  return `These dates overlap ${other.name}, which is on for ${when}. Only one offer can run at a time: change the dates so they don't overlap, or turn ${other.name} off first.`;
}

/** {pct} → the offer's discount (or the base), {ends} → "Dec 31". */
export function fillTokens(text: string | null | undefined, pct: number, endsOn: string | null | undefined): string {
  return (text ?? "").replaceAll("{pct}", String(pct)).replaceAll("{ends}", endsOn ? fmtMonthDay(endsOn) : "{ends}");
}

export interface OfferFields {
  name: string;
  active: boolean;
  starts_on: string | null;
  ends_on: string;
  headline: string;
  strip_text: string | null;
  strip_text_short: string | null;
  link_href: string;
  plans_note: string | null;
  popup_on: boolean;
  popup_body: string | null;
  popup_button: string | null;
  plan_discount_pct: number | null;
  snow: boolean;
  pauses_welcome: boolean;
  push_brief: string | null;
}

/** First thing that blocks saving, worded as how to fix it; null when it can be saved. */
export function validateOffer(f: OfferFields): string | null {
  if (!f.name.trim()) return "Give the offer a name, like Holiday 2026.";
  if (!f.ends_on) return "Pick the last day the offer runs.";
  if (f.starts_on && f.starts_on > f.ends_on) return "The end date is before the start date. Move the end date later or the start date earlier.";
  if (!f.headline.trim()) return "Add a headline. It leads the strip and the popup.";
  if (!f.link_href.trim().startsWith("/")) return "Start the link with / and a page on the site, like /packages#plans.";
  const pct = f.plan_discount_pct;
  if (pct != null && !(Number.isFinite(pct) && pct >= 0 && pct <= 100)) return "Set the discount between 0 and 100, or leave it blank to keep the base discount.";
  if (f.popup_on && !f.popup_button?.trim()) return "Add a button label for the popup, or turn the popup off.";
  return null;
}

/** Character guidance, not limits: past these the line wraps or runs long on the site. */
export const SOFT_LIMITS = { headline: 45, strip_text_short: 60 } as const;
