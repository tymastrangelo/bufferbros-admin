// Keeps the Google rating and reviews the website shows in step with the real profile.
// Daily (google-ads-sync cron): asks the Places API for the rating, the review count and the five
// newest reviews, writes settings.google_rating / google_review_count, and files any review we
// don't have yet in google_reviews (0047). Older reviews were seeded by hand; a seeded row is
// matched by author the first time Google returns it, so nothing doubles up.
// No GOOGLE_PLACES_API_KEY = does nothing. Google does not return owner replies here.
import type { SupabaseClient } from "@supabase/supabase-js";

/** "Buffer Bros Mobile Detailing", the 17-review service-area listing (not "Buffer Brothers"). */
const PLACE_ID = "ChIJH9LjnzToBi4ReKIQZW580R0";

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
    headers: { "X-Goog-Api-Key": key, "X-Goog-FieldMask": "rating,userRatingCount,reviews" },
    cache: "no-store",
  });
  const place = (await res.json()) as { rating?: number; userRatingCount?: number; reviews?: PlaceReview[]; error?: { message?: string } };
  if (!res.ok || typeof place.rating !== "number") return { ok: false as const, error: place.error?.message ?? `Places API ${res.status}` };

  const { error: setErr } = await db.from("settings").upsert([
    { key: "google_rating", value: String(place.rating) },
    { key: "google_review_count", value: String(place.userRatingCount ?? 0) },
  ]);
  if (setErr) return { ok: false as const, error: setErr.message };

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
  return { ok: true as const, rating: place.rating, count: place.userRatingCount ?? 0, added };
}
