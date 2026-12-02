"use server";
// Marketing → Offers. Owner-only like the rest of Marketing, always real data (never LARP).
// logActivity no-ops for the owner, but it's here so a future non-owner editor gets reported.

import { revalidatePath } from "next/cache";
import { ownerOnly } from "@/lib/auth";
import { change, logActivity } from "@/lib/notify";
import { fmtMonthDay, isLive, normalizeOffer, overlapError, overlappingOffer, validateOffer, type Offer, type OfferFields } from "@/lib/offers";
import { createClient } from "@/lib/supabase/server";
import { todayYmd } from "@/lib/time";
import type { ActionResult } from "./appointments";

// The live offer reprices plans everywhere (getCatalog) and shows in Settings, so refresh it all.
const refresh = () => revalidatePath("/", "layout");
const PATH = "/marketing/offers";

const text = (v: string | null | undefined) => v?.trim() || null;
const run = (o: Pick<Offer, "starts_on" | "ends_on">) => `${o.starts_on ? fmtMonthDay(o.starts_on) : "now"} to ${fmtMonthDay(o.ends_on)}`;
const pct = (v: number | null) => (v == null ? "base discount" : `${v}% off`);
const onOff = (v: unknown) => (v ? "on" : "off");

async function loadAll() {
  const db = await createClient({ realData: true });
  const { data, error } = await db.from("offers").select("*");
  return { db, offers: ((data ?? []) as Offer[]).map(normalizeOffer), error };
}

export async function saveOffer(fields: OfferFields, id?: string | null): Promise<ActionResult> {
  const denied = await ownerOnly("change offers");
  if (denied) return denied;
  // Named columns only: a server action is a public endpoint, so nothing else from the client lands.
  const row: OfferFields = {
    name: fields.name.trim(),
    active: !!fields.active,
    starts_on: fields.starts_on || null,
    ends_on: fields.ends_on,
    headline: fields.headline.trim(),
    strip_text: text(fields.strip_text),
    strip_text_short: text(fields.strip_text_short),
    link_href: fields.link_href.trim(),
    plans_note: text(fields.plans_note),
    popup_on: !!fields.popup_on,
    popup_body: text(fields.popup_body),
    popup_button: text(fields.popup_button),
    plan_discount_pct: fields.plan_discount_pct ?? null,
    snow: !!fields.snow,
    pauses_welcome: !!fields.pauses_welcome,
    push_brief: text(fields.push_brief),
  };
  const invalid = validateOffer(row);
  if (invalid) return { ok: false, error: invalid };

  const { db, offers, error: readErr } = await loadAll();
  if (readErr) return { ok: false, error: readErr.message };
  const before = id ? offers.find((o) => o.id === id) : null;
  if (id && !before) return { ok: false, error: "That offer was deleted. Close this and start a new one." };
  const today = todayYmd();
  const clash = overlappingOffer({ ...row, id }, offers, today);
  if (clash) return { ok: false, error: overlapError(clash, today) };

  const res = id
    ? await db.from("offers").update(row).eq("id", id).select("id").single()
    : await db.from("offers").insert(row).select("id").single();
  if (res.error) return { ok: false, error: res.error.message };
  await logActivity(
    before ? `edited the offer ${row.name}` : `added the offer ${row.name}`,
    [
      before && before.name !== row.name && `renamed from ${before.name}`,
      change("switch", before ? onOff(before.active) : null, onOff(row.active)),
      change("runs", before ? run(before) : null, run(row)),
      change("first plan detail", before ? pct(before.plan_discount_pct) : null, pct(row.plan_discount_pct)),
    ],
    PATH,
    { tags: ["label"] }
  );
  refresh();
  return { ok: true, id: res.data.id };
}

/** The row switch. Turning one on runs the same overlap check as saving. */
export async function setOfferActive(id: string, active: boolean): Promise<ActionResult> {
  const denied = await ownerOnly("turn offers on or off");
  if (denied) return denied;
  const { db, offers, error: readErr } = await loadAll();
  if (readErr) return { ok: false, error: readErr.message };
  const offer = offers.find((o) => o.id === id);
  if (!offer) return { ok: false, error: "That offer was deleted. Refresh the page." };
  const today = todayYmd();
  const clash = overlappingOffer({ ...offer, active }, offers, today);
  if (clash) return { ok: false, error: overlapError(clash, today) };
  const { error } = await db.from("offers").update({ active }).eq("id", id);
  if (error) return { ok: false, error: error.message };
  await logActivity(`turned ${onOff(active)} the offer ${offer.name}`, [`runs ${run(offer)}`, `first plan detail: ${pct(offer.plan_discount_pct)}`], PATH, {
    tags: ["label"],
  });
  refresh();
  return { ok: true, id };
}

/** Only an offer that isn't live: a live one has to be turned off first, on purpose. */
export async function deleteOffer(id: string): Promise<ActionResult> {
  const denied = await ownerOnly("delete offers");
  if (denied) return denied;
  const { db, offers, error: readErr } = await loadAll();
  if (readErr) return { ok: false, error: readErr.message };
  const offer = offers.find((o) => o.id === id);
  if (!offer) return { ok: true, id };
  if (isLive(offer, todayYmd())) return { ok: false, error: `${offer.name} is live on the site. Turn it off first, then delete it.` };
  const { error } = await db.from("offers").delete().eq("id", id);
  if (error) return { ok: false, error: error.message };
  await logActivity(`deleted the offer ${offer.name}`, [`ran ${run(offer)}`, `first plan detail: ${pct(offer.plan_discount_pct)}`], PATH, {
    tags: ["wastebasket"],
    priority: 4,
  });
  refresh();
  return { ok: true, id };
}
