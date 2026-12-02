import type { Metadata } from "next";
import { normalizeOffer, type Offer } from "@/lib/offers";
import { createClient } from "@/lib/supabase/server";
import { todayYmd } from "@/lib/time";
import { OffersClient } from "./offers-client";

export const metadata: Metadata = { title: "Offers" };
export const dynamic = "force-dynamic";

// Owner-only through the Marketing layout (requireOwner); the actions check again.
export default async function OffersPage({ searchParams }: { searchParams: Promise<{ offer?: string }> }) {
  const db = await createClient({ realData: true }); // Marketing is always real
  const [{ offer }, offersQ, baseQ] = await Promise.all([
    searchParams,
    db.from("offers").select("*").order("ends_on", { ascending: false }),
    db.from("settings").select("value").eq("key", "plan_initial_discount_pct").maybeSingle(),
  ]);
  const base = Number(baseQ.data?.value);
  return (
    <OffersClient
      offers={((offersQ.data ?? []) as Offer[]).map(normalizeOffer)}
      basePct={Number.isFinite(base) ? base : 10}
      today={todayYmd()}
      openId={offer ?? null}
    />
  );
}
