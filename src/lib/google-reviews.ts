// Keeps the Google rating and reviews the website shows in step with the real profile.
// Daily (google-ads-sync cron): asks the Places API for the rating, the review count and the five
// newest reviews, writes settings.google_rating / google_review_count, and files any review we
// don't have yet in google_reviews (0047). Older reviews were seeded by hand; a seeded row is
// matched by author the first time Google returns it, so nothing doubles up.
// Also copies the listing's opening hours into settings.google_hours (JSON, see parseOpeningHours) for the website.
// No GOOGLE_PLACES_API_KEY = does nothing. Google does not return owner replies here.
import type { SupabaseClient } from "@supabase/supabase-js";

/** "Buffer Bros Mobile Detailing", the 17-review service-area listing (not "Buffer Brothers"). */
const PLACE_ID = "ChIJH9LjnzToBi4ReKIQZW580R0";

interface PlacePoint { day?: number; hour?: number; minute?: number }
interface PlaceHours { periods?: { open?: PlacePoint; close?: PlacePoint }[]; weekdayDescriptions?: string[] }

/** One open stretch. day 0 = Sunday (as Google gives it). `closeDay` only when it closes on a later day
 *  (past midnight). `allDay` replaces open/close for a 24-hour day. */
export type HoursDay = { day: number; open?: string; close?: string; closeDay?: number; allDay?: true };
export interface StoredHours { days: HoursDay[]; text: string[]; syncedAt: string }

const hhmm = (p: PlacePoint) => `${String(p.hour ?? 0).padStart(2, "0")}:${String(p.minute ?? 0).padStart(2, "0")}`;

/** Places `regularOpeningHours` to the `settings.google_hours` shape. Closed days simply have no entry.
 *  A 24/7 listing (one period, Sunday 00:00, no close) becomes seven `{ day, allDay: true }` entries.
 *  Returns null when the listing has no usable hours, so the caller keeps whatever is stored. */
export function parseOpeningHours(h: PlaceHours | undefined, now = new Date()): StoredHours | null {
  const periods = (h?.periods ?? []).filter((p) => p.open && typeof p.open.day === "number");
  if (!periods.length) return null;
  const days: HoursDay[] = [];
  if (periods.length === 1 && !periods[0].close && periods[0].open!.day === 0 && !periods[0].open!.hour && !periods[0].open!.minute) {
    for (let day = 0; day < 7; day++) days.push({ day, allDay: true });
  } else {
    for (const p of periods) {
      if (!p.close) continue; // no close and not 24/7: nothing we can state
      const d: HoursDay = { day: p.open!.day!, open: hhmm(p.open!), close: hhmm(p.close) };
      if (typeof p.close.day === "number" && p.close.day !== d.day) d.closeDay = p.close.day;
      days.push(d);
    }
    if (!days.length) return null;
    days.sort((a, b) => a.day - b.day || (a.open! < b.open! ? -1 : 1));
  }
  return { days, text: h?.weekdayDescriptions ?? [], syncedAt: now.toISOString() };
}

interface PlaceReview {
  name: string;
  rating: number;
  publishTime?: string;
  text?: { text?: string };
  originalText?: { text?: string };
  authorAttribution?: { displayName?: string };
}

export async function syncGoogleReviews(db: SupabaseClient, key = process.env.GOOGLE_PLACES_API_KEY) {
  if (!key) return { ok: false as const, error: "GOOGLE_PLACES_API_KEY is not set" };
  const res = await fetch(`https://places.googleapis.com/v1/places/${PLACE_ID}`, {
    headers: { "X-Goog-Api-Key": key, "X-Goog-FieldMask": "rating,userRatingCount,reviews,regularOpeningHours" },
    cache: "no-store",
  });
  const place = (await res.json()) as { rating?: number; userRatingCount?: number; reviews?: PlaceReview[]; regularOpeningHours?: PlaceHours; error?: { message?: string } };
  if (!res.ok || typeof place.rating !== "number") return { ok: false as const, error: place.error?.message ?? `Places API ${res.status}` };

  const { error: setErr } = await db.from("settings").upsert([
    { key: "google_rating", value: String(place.rating) },
    { key: "google_review_count", value: String(place.userRatingCount ?? 0) },
  ]);
  if (setErr) return { ok: false as const, error: setErr.message };

  // Opening hours: never throws, never blanks a stored value. "kept" = Google returned no hours.
  let hours: string = "kept";
  try {
    const parsed = parseOpeningHours(place.regularOpeningHours);
    if (parsed) {
      const { error } = await db.from("settings").upsert({ key: "google_hours", value: JSON.stringify(parsed) });
      hours = error ? `error: ${error.message}` : "updated";
    }
  } catch (e) {
    hours = `error: ${e instanceof Error ? e.message : String(e)}`;
  }

  const { data: have } = await db.from("google_reviews").select("id,source_id,author");
  const rows = (have ?? []) as { id: string; source_id: string | null; author: string }[];
  let added = 0;
  for (const r of place.reviews ?? []) {
    const author = r.authorAttribution?.displayName?.trim() || "Google user";
    const fields = { source_id: r.name, author, rating: r.rating, body: (r.originalText?.text ?? r.text?.text)?.trim() || null, posted_on: r.publishTime?.slice(0, 10) ?? null };
    const known = rows.find((x) => x.source_id === r.name) ?? rows.find((x) => !x.source_id && x.author.toLowerCase() === author.toLowerCase());
    if (known) await db.from("google_reviews").update(fields).eq("id", known.id);
    else {
      await db.from("google_reviews").insert(fields);
      added++;
    }
  }
  return { ok: true as const, rating: place.rating, count: place.userRatingCount ?? 0, added, hours };
}
