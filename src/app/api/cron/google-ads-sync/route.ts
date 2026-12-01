import { NextResponse } from "next/server";
import { syncGoogleAds } from "@/lib/ads-sync";
import { syncGoogleReviews } from "@/lib/google-reviews";
import { createServiceClient } from "@/lib/supabase/server";

// Nightly Vercel cron (see vercel.json): pull Google Ads campaigns + spend into the
// dashboard, and the Google rating + newest reviews for the website. Errors are recorded on the Ads page's status card, never thrown here.
export async function GET(request: Request) {
  const auth = request.headers.get("authorization");
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const result = await syncGoogleAds();
  // Same run: refresh the Google rating + reviews the website shows. Never fails the ads sync.
  const reviews = await syncGoogleReviews(createServiceClient()).catch((e: Error) => ({ ok: false as const, error: e.message }));
  return NextResponse.json({ ...result, reviews });
}
