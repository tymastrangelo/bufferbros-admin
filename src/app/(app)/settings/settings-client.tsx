"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { BlockSheet } from "@/components/block-sheet";
import { setLarp } from "@/lib/actions/view";
import { IconChevronRight } from "@/components/icons";
import { Busy, ConfirmPanel, ErrorNote, Field, PageHeader, SectionLabel, SuccessButton } from "@/components/ui";
import {
  type AddonInput,
  changePassword,
  deleteAddon,
  deleteBlock,
  saveAddons,
  savePlanPricing,
  saveServicePricing,
  saveSettings,
  saveWeeklyHours,
  sendTestEmail,
  saveServiceChecklist,
} from "@/lib/actions/settings";
import { createClient } from "@/lib/supabase/client";
import { fmtDateShort, minToLabel, todayYmd, WEEKDAYS } from "@/lib/time";
import type { Block, PlanCadence, PlanPricing, Service, ServicePricing, SizeId, WeeklyHours } from "@/lib/types";

// ponytail: tables fill 100% width; tighter cell padding on mobile so the pricing
// grids fit a phone without side-scroll. overflow-x-auto stays as a last-resort guard.
const GRID_TABLE = "tbl w-full [&_th]:px-2 [&_td]:px-2 sm:[&_th]:px-3 sm:[&_td]:px-3";

const SIZE_IDS: SizeId[] = ["sedan", "midsize", "large"];
const SIZE_SHORT = { sedan: "Sedan", midsize: "Midsize", large: "Large" };
const CADENCE_IDS: PlanCadence[] = ["weekly", "biweekly", "monthly"];

function minToInput(min: number) {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}
function inputToMin(v: string) {
  const [h, m] = v.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function useSave() {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "saving" | "saved" | string>("idle");
  async function run(fn: () => Promise<{ ok: boolean; error?: string }>) {
    setState("saving");
    const res = await fn();
    if (!res.ok) return setState(res.error ?? "Failed.");
    setState("saved");
    router.refresh();
    setTimeout(() => setState("idle"), 2000);
  }
  return { state, run };
}

function SaveButton({ state, onClick }: { state: string; onClick: () => void }) {
  return (
    <SuccessButton state={state} onClick={onClick}>
      Save
    </SuccessButton>
  );
}

// ponytail: native <details> keeps every section collapsed to its title — no state,
// no JS. Content stays mounted either way, so open/save/collapse loses nothing.
// The per-section `note` blurbs stay in code for reference but don't render —
// they only surface as a hover tooltip on the title, keeping the page clean.
function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <details className="disclose card group">
      <summary
        title={note}
        className="cursor-pointer select-none list-none [&::-webkit-details-marker]:hidden px-4 md:px-5 py-3.5 flex items-center gap-3 rounded-[inherit] transition-colors hover:bg-subtle"
      >
        <h2 className="h-card grow">{title}</h2>
        <IconChevronRight width={16} height={16} className="text-faint transition-transform duration-200 group-open:rotate-90" />
      </summary>
      <div className="px-4 md:px-5 pb-4 md:pb-5">{children}</div>
    </details>
  );
}

function SettingsGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section>
      <SectionLabel>{label}</SectionLabel>
      <div className="flex flex-col gap-2">{children}</div>
    </section>
  );
}

export function SettingsClient({
  services,
  pricing,
  planPricing,
  hours,
  blocks,
  settings,
  emailFrom,
  userEmail,
  larp,
}: {
  services: Service[];
  pricing: ServicePricing[];
  planPricing: PlanPricing[];
  hours: WeeklyHours[];
  blocks: Block[];
  settings: Record<string, string>;
  emailFrom: string;
  userEmail: string;
  larp: boolean;
}) {
  return (
    <div className="page max-w-3xl">
      <PageHeader title="Settings" sub="Everything here saves to the database and drives the booking site live." />
      <div className="flex flex-col gap-7">
        <SettingsGroup label="Pricing">
          <PricingSection pricing={pricing} />
          <IncludedSection services={services} />
          <CeramicSection pricing={pricing} settings={settings} />
          <BoatSection pricing={pricing} settings={settings} />
          <AddonsSection services={services} pricing={pricing} />
          <PlanPricingSection planPricing={planPricing} settings={settings} />
        </SettingsGroup>
        <SettingsGroup label="Schedule & booking">
          <HoursSection hours={hours} settings={settings} />
          <BlocksSection blocks={blocks} />
        </SettingsGroup>
        <SettingsGroup label="Clients & money">
          <OutreachSection settings={settings} />
          <SplitSection settings={settings} />
        </SettingsGroup>
        <SettingsGroup label="System">
          <EmailSection emailFrom={emailFrom} />
          <AccountSection userEmail={userEmail} larp={larp} />
        </SettingsGroup>
      </div>
    </div>
  );
}

function PricingSection({ pricing }: { pricing: ServicePricing[] }) {
  const { state, run } = useSave();
  const [rows, setRows] = useState(() => {
    const map = new Map<string, ServicePricing>();
    for (const p of pricing) if (p.service_id === "standard") map.set(p.size_id, p);
    return map;
  });
  const get = (size: string) => rows.get(size) ?? { service_id: "standard", size_id: size, price: 0, minutes: 0 };
  const set = (size: string, field: "price" | "minutes", v: number) =>
    setRows(new Map(rows).set(size, { ...get(size), [field]: v }));

  return (
    <Section
      title="The Standard Detail"
      note="Saved to the database — drives both this dashboard and the public booking site."
    >
      <div className="overflow-x-auto">
        <table className={GRID_TABLE}>
          <thead>
            <tr>
              <th>Size</th>
              <th>Price</th>
              <th>Minutes</th>
            </tr>
          </thead>
          <tbody>
            {SIZE_IDS.map((size) => (
              <tr key={size}>
                <td className="font-medium">{SIZE_SHORT[size]}</td>
                <td>
                  <input
                    type="number"
                    className="input num max-w-[90px]! h-8!"
                    value={get(size).price}
                    onChange={(e) => set(size, "price", Number(e.target.value))}
                    aria-label={`${size} price`}
                  />
                </td>
                <td>
                  <input
                    type="number"
                    step={15}
                    className="input num max-w-[90px]! h-8!"
                    value={get(size).minutes}
                    onChange={(e) => set(size, "minutes", Number(e.target.value))}
                    aria-label={`${size} minutes`}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3">
        <SaveButton state={state} onClick={() => run(() => saveServicePricing([...rows.values()]))} />
      </div>
    </Section>
  );
}

/** What's included: one step per line per base service. Seeds each new job's checklist. */
function IncludedSection({ services }: { services: Service[] }) {
  const std = services.find((s) => s.id === "standard");
  const cer = services.find((s) => s.id === "ceramic-coating");
  const [stdText, setStdText] = useState((std?.checklist ?? []).join("\n"));
  const [cerText, setCerText] = useState((cer?.checklist ?? []).join("\n"));
  const { state, run } = useSave();
  return (
    <Section
      title="What's included"
      note="One step per line. Every new job gets this list to tick through on site; add-ons add their own line automatically."
    >
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="The Standard Detail" hint="What the website promises — keep them matching.">
          <textarea className="textarea min-h-40" value={stdText} onChange={(e) => setStdText(e.target.value)} />
        </Field>
        {cer && (
          <Field label="Ceramic Coating">
            <textarea className="textarea min-h-40" value={cerText} onChange={(e) => setCerText(e.target.value)} />
          </Field>
        )}
      </div>
      <div className="mt-3">
        <SaveButton
          state={state}
          onClick={() =>
            run(async () => {
              const a = await saveServiceChecklist("standard", stdText.split("\n"));
              if (!a.ok) return a;
              return cer ? saveServiceChecklist("ceramic-coating", cerText.split("\n")) : a;
            })
          }
        />
      </div>
    </Section>
  );
}

function CeramicSection({ pricing, settings }: { pricing: ServicePricing[]; settings: Record<string, string> }) {
  const { state, run } = useSave();
  const [rows, setRows] = useState(() => {
    const map = new Map<string, ServicePricing>();
    for (const p of pricing) if (p.service_id === "ceramic-coating") map.set(p.size_id, p);
    return map;
  });
  const [leadDays, setLeadDays] = useState(settings.ceramic_lead_days ?? "7");
  const [depositPct, setDepositPct] = useState(settings.ceramic_deposit_pct ?? "50");
  const get = (size: string) =>
    rows.get(size) ?? { service_id: "ceramic-coating", size_id: size, price: 0, minutes: 480 };
  const set = (size: string, field: "price" | "minutes", v: number) =>
    setRows(new Map(rows).set(size, { ...get(size), [field]: v }));

  return (
    <Section
      title="Ceramic Coating"
      note="Includes a full Standard Detail. Quote builder + booking only — not sold on the website. Client needs a garage and keeps the car in it 24h after."
    >
      <div className="overflow-x-auto">
        <table className={GRID_TABLE}>
          <thead>
            <tr>
              <th>Size</th>
              <th>Price</th>
              <th>Minutes</th>
            </tr>
          </thead>
          <tbody>
            {SIZE_IDS.map((size) => (
              <tr key={size}>
                <td className="font-medium">{SIZE_SHORT[size]}</td>
                <td>
                  <input
                    type="number"
                    className="input num max-w-[90px]! h-8!"
                    value={get(size).price}
                    onChange={(e) => set(size, "price", Number(e.target.value))}
                    aria-label={`ceramic ${size} price`}
                  />
                </td>
                <td>
                  <input
                    type="number"
                    step={15}
                    className="input num max-w-[90px]! h-8!"
                    value={get(size).minutes}
                    onChange={(e) => set(size, "minutes", Number(e.target.value))}
                    aria-label={`ceramic ${size} minutes`}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 max-w-sm">
        <label className="block">
          <span className="label block mb-1">Min notice (days)</span>
          <input type="number" min={0} className="input num" value={leadDays} onChange={(e) => setLeadDays(e.target.value)} />
        </label>
        <label className="block">
          <span className="label block mb-1">Deposit %</span>
          <input type="number" min={0} max={100} className="input num" value={depositPct} onChange={(e) => setDepositPct(e.target.value)} />
        </label>
      </div>
      <div className="mt-3">
        <SaveButton
          state={state}
          onClick={() =>
            run(async () => {
              const a = await saveServicePricing([...rows.values()]);
              if (!a.ok) return a;
              return saveSettings({ ceramic_lead_days: leadDays, ceramic_deposit_pct: depositPct });
            })
          }
        />
      </div>
    </Section>
  );
}

// The boat detail's per-foot service menu — jobs pick which services apply.
// size_id doubles as the component key in service_pricing. "Maintenance wash" is
// the recurring-plan rate; "Deluxe wash" + "Spray wax" is the default one-off job.
const BOAT_COMPONENTS = [
  { id: "maintenance-ft", label: "Maintenance wash" },
  { id: "wash-ft", label: "Deluxe wash" },
  { id: "wax-ft", label: "Spray wax" },
  { id: "interior-ft", label: "Interior cabin" },
  { id: "oxidation-ft", label: "Hull / oxidation removal" },
  { id: "sealant-ft", label: "Polymer sealant" },
  { id: "ceramic-ft", label: "Ceramic coating" },
] as const;

function BoatSection({ pricing, settings }: { pricing: ServicePricing[]; settings: Record<string, string> }) {
  const { state, run } = useSave();
  const [rows, setRows] = useState(() => {
    const map = new Map<string, { price: number; minutes: number }>();
    for (const c of BOAT_COMPONENTS) {
      const r = pricing.find((p) => p.service_id === "boat-detail" && p.size_id === c.id);
      map.set(c.id, { price: Number(r?.price ?? 0), minutes: r?.minutes ?? 0 });
    }
    return map;
  });
  const set = (id: string, field: "price" | "minutes", v: number) =>
    setRows(new Map(rows).set(id, { ...rows.get(id)!, [field]: v }));

  const [tier2From, setTier2From] = useState(settings.boat_tier2_from_ft ?? "30");
  const [tier2Pct, setTier2Pct] = useState(settings.boat_tier2_pct ?? "125");
  const [tier3From, setTier3From] = useState(settings.boat_tier3_from_ft ?? "45");
  const [tier3Pct, setTier3Pct] = useState(settings.boat_tier3_pct ?? "175");
  const [level2Pct, setLevel2Pct] = useState(settings.boat_level2_pct ?? "120");
  const [level3Pct, setLevel3Pct] = useState(settings.boat_level3_pct ?? "150");
  const [dockPct, setDockPct] = useState(settings.boat_dock_pct ?? "15");

  const deluxe = (rows.get("wash-ft")?.price ?? 0) + (rows.get("wax-ft")?.price ?? 0);
  const tierPct = (ft: number) =>
    ft >= Number(tier3From || 0) ? Number(tier3Pct) || 100 : ft >= Number(tier2From || 0) ? Number(tier2Pct) || 100 : 100;
  const ex = (ft: number) =>
    `${ft} ft ≈ $${Math.round(((ft * deluxe * tierPct(ft)) / 100) * (1 + (Number(dockPct) || 0) / 100))}`;

  const numField = (label: string, value: string, onChange: (v: string) => void, suffix: string) => (
    <label className="block">
      <span className="label block mb-1">
        {label} <span className="normal-case">({suffix})</span>
      </span>
      <input type="number" min={0} className="input num" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );

  return (
    <Section
      title="Boat Detail"
      note="A per-foot service menu — jobs pick which services apply (deluxe wash + spray wax is the default; maintenance wash is the plan rate). Rates scale up by hull size, condition, and in-water vs trailer. Every quote is still adjustable per job."
    >
      <div className="overflow-x-auto">
        <table className={GRID_TABLE}>
          <thead>
            <tr>
              <th>Service</th>
              <th>$ / ft</th>
              <th>Min / ft</th>
            </tr>
          </thead>
          <tbody>
            {BOAT_COMPONENTS.map((c) => (
              <tr key={c.id}>
                <td className="font-medium">{c.label}</td>
                <td>
                  <input
                    type="number"
                    min={0}
                    className="input num max-w-[90px]! h-8!"
                    value={rows.get(c.id)!.price}
                    onChange={(e) => set(c.id, "price", Number(e.target.value))}
                    aria-label={`${c.label} $ per foot`}
                  />
                </td>
                <td>
                  <input
                    type="number"
                    min={0}
                    className="input num max-w-[90px]! h-8!"
                    value={rows.get(c.id)!.minutes}
                    onChange={(e) => set(c.id, "minutes", Number(e.target.value))}
                    aria-label={`${c.label} minutes per foot`}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="label mt-4 mb-1.5">Bigger boats cost more per foot</p>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {numField("Tier 2 from", tier2From, setTier2From, "ft")}
        {numField("Tier 2 rate", tier2Pct, setTier2Pct, "%")}
        {numField("Tier 3 from", tier3From, setTier3From, "ft")}
        {numField("Tier 3 rate", tier3Pct, setTier3Pct, "%")}
      </div>
      <p className="label mt-4 mb-1.5">Condition &amp; access</p>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {numField("Average condition", level2Pct, setLevel2Pct, "%")}
        {numField("Neglected / oxidized", level3Pct, setLevel3Pct, "%")}
        {numField("In-water base", dockPct, setDockPct, "+%")}
      </div>
      <p className="text-xs text-faint mt-1.5">
        Quotes assume the boat is in the water (base price includes this %) — a boat on a trailer shows it as a discount.
      </p>

      <p className="text-dense text-ink-2 mt-3 num">
        Deluxe wash &amp; wax, maintained, in the water: {ex(20)} · {ex(35)} · {ex(60)}
      </p>
      <div className="mt-3">
        <SaveButton
          state={state}
          onClick={() =>
            run(async () => {
              const a = await saveServicePricing(
                BOAT_COMPONENTS.map((c) => ({ service_id: "boat-detail", size_id: c.id, ...rows.get(c.id)! }))
              );
              if (!a.ok) return a;
              return saveSettings({
                boat_tier2_from_ft: tier2From,
                boat_tier2_pct: tier2Pct,
                boat_tier3_from_ft: tier3From,
                boat_tier3_pct: tier3Pct,
                boat_level2_pct: level2Pct,
                boat_level3_pct: level3Pct,
                boat_dock_pct: dockPct,
              });
            })
          }
        />
      </div>
    </Section>
  );
}

interface AddonDraft {
  id: string | null; // null = not saved yet; id is minted from the name on save
  name: string;
  note: string;
  perSize: boolean;
  flat: { price: number; minutes: number };
  sizes: Record<SizeId, { price: number; minutes: number }>;
}

const slugify = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);

function AddonsSection({ services, pricing }: { services: Service[]; pricing: ServicePricing[] }) {
  const { state, run } = useSave();
  const [open, setOpen] = useState<number | null>(null);
  const [removing, setRemoving] = useState<number | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<AddonDraft[]>(() =>
    services
      .filter((s) => s.kind === "addon")
      .map((s) => {
        const rows = pricing.filter((p) => p.service_id === s.id);
        const flat = rows.find((p) => p.size_id === "*") ?? rows[0] ?? { price: 0, minutes: 0 };
        const perSize = rows.some((p) => p.size_id !== "*");
        const sizeRow = (size: SizeId) => {
          const r = rows.find((p) => p.size_id === size) ?? flat;
          return { price: r.price, minutes: r.minutes };
        };
        return {
          id: s.id,
          name: s.name,
          note: s.note ?? "",
          perSize,
          flat: { price: flat.price, minutes: flat.minutes },
          sizes: { sedan: sizeRow("sedan"), midsize: sizeRow("midsize"), large: sizeRow("large") },
        };
      })
  );

  const patch = (i: number, p: Partial<AddonDraft>) =>
    setDrafts(drafts.map((d, j) => (j === i ? { ...d, ...p } : d)));

  async function remove(i: number) {
    const d = drafts[i];
    setRemoveError(null);
    if (d.id) {
      const res = await deleteAddon(d.id);
      if (!res.ok) return setRemoveError(res.error);
    }
    setRemoving(null);
    setOpen(null);
    setDrafts(drafts.filter((_, j) => j !== i));
  }

  const priceSummary = (d: AddonDraft) =>
    d.perSize
      ? `$${Math.min(...SIZE_IDS.map((s) => d.sizes[s].price))}–${Math.max(...SIZE_IDS.map((s) => d.sizes[s].price))}`
      : `$${d.flat.price} · ${d.flat.minutes}m`;

  function save() {
    run(async () => {
      const taken = new Set(drafts.map((d) => d.id).filter(Boolean) as string[]);
      const payload: AddonInput[] = [];
      for (const d of drafts) {
        let id = d.id;
        if (!id) {
          id = slugify(d.name);
          if (!id) return { ok: false as const, error: "Every add-on needs a name." };
          while (taken.has(id) || id === "standard") id = `${id}-2`;
          taken.add(id);
        }
        payload.push({
          id,
          name: d.name,
          note: d.note || null,
          pricing: d.perSize
            ? SIZE_IDS.map((s) => ({ size_id: s, ...d.sizes[s] }))
            : [{ size_id: "*", ...d.flat }],
        });
      }
      return saveAddons(payload);
    });
  }

  const numInput = (value: number, onChange: (v: number) => void, label: string, step = 1) => (
    <input
      type="number"
      step={step}
      className="input num max-w-[90px]! h-8!"
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      aria-label={label}
    />
  );

  return (
    <Section title="Add-ons" note="Tap an add-on to edit it. Name, note, and prices show on the booking site exactly as entered here.">
      <div className="flex flex-col divide-y divide-line border border-line rounded-md overflow-hidden">
        {drafts.map((d, i) => (
          <div key={d.id ?? `new-${i}`} className="bg-card">
            <button
              type="button"
              className="w-full flex items-center gap-3 px-3 py-2.5 text-left"
              onClick={() => setOpen(open === i ? null : i)}
              aria-expanded={open === i}
            >
              <span className="text-sm font-medium grow truncate">{d.name || "New add-on"}</span>
              <span className="text-dense text-faint num shrink-0">{priceSummary(d)}</span>
              <span className={`text-faint text-xs transition-transform ${open === i ? "rotate-90" : ""}`}>▸</span>
            </button>
            {open === i && (
              <div className="px-3 pb-3 flex flex-col gap-2">
                <input
                  className="input h-8!"
                  placeholder="Add-on name"
                  value={d.name}
                  onChange={(e) => patch(i, { name: e.target.value })}
                />
                <input
                  className="input h-8!"
                  placeholder="Short note shown under the name (optional)"
                  value={d.note}
                  onChange={(e) => patch(i, { note: e.target.value })}
                />
                <label className="flex items-center gap-2 text-dense">
                  <input
                    type="checkbox"
                    checked={d.perSize}
                    onChange={(e) =>
                      patch(i, {
                        perSize: e.target.checked,
                        // seed all sizes from the flat price when switching over
                        sizes: e.target.checked ? { sedan: d.flat, midsize: d.flat, large: d.flat } : d.sizes,
                        flat: e.target.checked ? d.flat : d.sizes.sedan,
                      })
                    }
                  />
                  Price varies by vehicle size
                </label>
                {d.perSize ? (
                  <div className="flex flex-col gap-1.5">
                    <div className="grid grid-cols-[70px_1fr_1fr] gap-2 items-center text-xs text-faint">
                      <span />
                      <span>Price</span>
                      <span>Extra min</span>
                    </div>
                    {SIZE_IDS.map((s) => (
                      <div key={s} className="grid grid-cols-[70px_1fr_1fr] gap-2 items-center">
                        <span className="text-dense font-medium">{SIZE_SHORT[s]}</span>
                        {numInput(d.sizes[s].price, (v) => patch(i, { sizes: { ...d.sizes, [s]: { ...d.sizes[s], price: v } } }), `${d.name} ${s} price`)}
                        {numInput(d.sizes[s].minutes, (v) => patch(i, { sizes: { ...d.sizes, [s]: { ...d.sizes[s], minutes: v } } }), `${d.name} ${s} minutes`, 15)}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-dense">
                    <span className="text-faint">Price</span>
                    {numInput(d.flat.price, (v) => patch(i, { flat: { ...d.flat, price: v } }), `${d.name} price`)}
                    <span className="text-faint ml-2">Extra min</span>
                    {numInput(d.flat.minutes, (v) => patch(i, { flat: { ...d.flat, minutes: v } }), `${d.name} minutes`, 15)}
                  </div>
                )}
                {removing === i ? (
                  <ConfirmPanel
                    title={`Remove “${d.name}”?`}
                    consequence="It disappears from the booking site immediately. Past appointments keep their records."
                    confirmLabel="Remove add-on"
                    busyLabel="Removing…"
                    destructive
                    onCancel={() => setRemoving(null)}
                    onConfirm={() => remove(i)}
                  >
                    <ErrorNote>{removeError}</ErrorNote>
                  </ConfirmPanel>
                ) : (
                  <button className="btn btn-sm btn-danger self-start mt-1" onClick={() => (d.id ? setRemoving(i) : remove(i))}>
                    Remove add-on
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-2">
        <button
          className="btn btn-sm"
          onClick={() => {
            setDrafts([
              ...drafts,
              {
                id: null,
                name: "",
                note: "",
                perSize: false,
                flat: { price: 0, minutes: 30 },
                sizes: { sedan: { price: 0, minutes: 30 }, midsize: { price: 0, minutes: 30 }, large: { price: 0, minutes: 30 } },
              },
            ]);
            setOpen(drafts.length);
          }}
        >
          Add add-on
        </button>
        <SaveButton state={state} onClick={save} />
      </div>
    </Section>
  );
}

function PlanPricingSection({ planPricing, settings }: { planPricing: PlanPricing[]; settings: Record<string, string> }) {
  const { state, run } = useSave();
  const [rows, setRows] = useState(() => new Map(planPricing.map((p) => [`${p.cadence}:${p.size_id}`, p.price])));
  const [initialPct, setInitialPct] = useState(settings.plan_initial_discount_pct ?? "10");
  const [prepayPct, setPrepayPct] = useState(settings.prepay_discount_pct ?? "5");
  const [multiCarPct, setMultiCarPct] = useState(settings.multi_car_discount_pct ?? "5");
  return (
    <Section
      title="Maintenance plan pricing"
      note="Backend only — these prices no longer show on the public website (quoted after the initial detail). Auto-suggested when creating a plan."
    >
      <div className="overflow-x-auto">
        <table className={GRID_TABLE}>
          <thead>
            <tr>
              <th>Cadence</th>
              {SIZE_IDS.map((s) => (
                <th key={s}>{SIZE_SHORT[s]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {CADENCE_IDS.map((c) => (
              <tr key={c}>
                <td className="font-medium capitalize">{c}</td>
                {SIZE_IDS.map((s) => (
                  <td key={s}>
                    <input
                      type="number"
                      className="input num max-w-[80px]! h-8!"
                      value={rows.get(`${c}:${s}`) ?? 0}
                      onChange={(e) => setRows(new Map(rows).set(`${c}:${s}`, Number(e.target.value)))}
                      aria-label={`${c} ${s} price`}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 max-w-sm">
        <label className="block">
          <span className="label block mb-1">Initial detail discount %</span>
          <input type="number" min={0} max={100} className="input num" value={initialPct} onChange={(e) => setInitialPct(e.target.value)} />
        </label>
        <label className="block">
          <span className="label block mb-1">Prepay discount %</span>
          <input type="number" min={0} max={100} className="input num" value={prepayPct} onChange={(e) => setPrepayPct(e.target.value)} />
        </label>
        <label className="block">
          <span className="label block mb-1">Multi-car discount %</span>
          <input type="number" min={0} max={100} className="input num" value={multiCarPct} onChange={(e) => setMultiCarPct(e.target.value)} />
        </label>
      </div>
      <p className="text-dense text-ink-2 mt-1.5">
        Initial detail: every new plan client starts with a full Standard Detail at this discount. Prepay: applies when a
        client pays a quarter (or more) of visits up front. Multi-car: off the suggested per-visit price when a plan
        covers 2+ cars cleaned in the same visit.
      </p>
      <div className="mt-3">
        <SaveButton
          state={state}
          onClick={() =>
            run(async () => {
              const a = await savePlanPricing(
                [...rows.entries()].map(([k, price]) => {
                  const [cadence, size_id] = k.split(":");
                  return { cadence, size_id, price };
                })
              );
              if (!a.ok) return a;
              return saveSettings({ plan_initial_discount_pct: initialPct, prepay_discount_pct: prepayPct, multi_car_discount_pct: multiCarPct });
            })
          }
        />
      </div>
    </Section>
  );
}

function OutreachSection({ settings }: { settings: Record<string, string> }) {
  const { state, run } = useSave();
  const [afterDays, setAfterDays] = useState(settings.outreach_after_days ?? "60");
  const [reviewDays, setReviewDays] = useState(settings.review_ask_window_days ?? "14");
  const [refCredit, setRefCredit] = useState(settings.referral_credit ?? "10");
  const [makeGood, setMakeGood] = useState(settings.make_good_credit ?? "20");
  const [pushBrief, setPushBrief] = useState(settings.push_brief ?? "");
  const [pushEnds, setPushEnds] = useState(settings.push_ends_on ?? "");
  const pushLive = !!pushBrief.trim() && !!pushEnds && pushEnds >= todayYmd();
  return (
    <Section
      title="Client outreach & referrals"
      note="Drives the Reach out and Ask for a review lists on Today, and the referral credit amount."
    >
      <div className="grid grid-cols-2 gap-3 max-w-sm">
        <label className="block">
          <span className="label block mb-1">Reach out after (days)</span>
          <input type="number" min={1} className="input num" value={afterDays} onChange={(e) => setAfterDays(e.target.value)} />
        </label>
        <label className="block">
          <span className="label block mb-1">Review ask window (days)</span>
          <input type="number" min={1} className="input num" value={reviewDays} onChange={(e) => setReviewDays(e.target.value)} />
        </label>
        <label className="block">
          <span className="label block mb-1">Referral credit ($ each)</span>
          <input type="number" min={0} className="input num" value={refCredit} onChange={(e) => setRefCredit(e.target.value)} />
        </label>
        <label className="block">
          <span className="label block mb-1">Make-good credit ($ off)</span>
          <input type="number" min={0} className="input num" value={makeGood} onChange={(e) => setMakeGood(e.target.value)} />
        </label>
      </div>
      <p className="text-dense text-ink-2 mt-1.5">
        Active clients surface on Today once their last detail and last touch are both older than the reach-out window
        and nothing is booked. Fresh details stay in the review-ask list this many days. Referral credit lands on both
        ledgers when you tap “Credit both” on the new client&apos;s profile. The make-good credit is what “Handle an issue”
        offers off their next visit when it&apos;s on us (we moved them, ran late, or missed something). 0 turns it off.
      </p>
      <div className="mt-4 grid gap-3 max-w-xl">
        <Field
          label="Current push"
          hint="Say what you want to push, in your own words: the offer, who it's for, the exact terms. Every follow-up draft reads this and works it in where it fits. Only what's written here gets promised."
        >
          <textarea className="textarea min-h-40" value={pushBrief} onChange={(e) => setPushBrief(e.target.value)} placeholder="Holiday referral: give $20, get $20…" />
        </Field>
        <Field label="Runs through" hint={pushLive ? "On. Drafts pick it up on the next text sync." : "Off until there's a push and an end date that hasn't passed."}>
          <input type="date" className="input num max-w-48" value={pushEnds} onChange={(e) => setPushEnds(e.target.value)} />
        </Field>
      </div>
      <div className="mt-3">
        <SaveButton
          state={state}
          onClick={() =>
            run(() =>
              saveSettings({ outreach_after_days: afterDays, review_ask_window_days: reviewDays, referral_credit: refCredit, make_good_credit: makeGood, push_brief: pushBrief.trim(), push_ends_on: pushEnds })
            )
          }
        />
      </div>
    </Section>
  );
}

function HoursSection({ hours, settings }: { hours: WeeklyHours[]; settings: Record<string, string> }) {
  const { state, run } = useSave();
  const [rows, setRows] = useState<WeeklyHours[]>(
    Array.from({ length: 7 }, (_, d) => hours.find((h) => h.weekday === d) ?? { weekday: d, enabled: true, open_min: 480, close_min: 1080 })
  );
  const [gran, setGran] = useState(settings.slot_granularity_min ?? "30");
  const [lead, setLead] = useState(settings.min_lead_min ?? "180");
  const [buffer, setBuffer] = useState(settings.buffer_min ?? "30");

  const setRow = (d: number, patch: Partial<WeeklyHours>) =>
    setRows(rows.map((r) => (r.weekday === d ? { ...r, ...patch } : r)));

  return (
    <Section title="Hours & booking rules" note="Drives the public booking page and the availability engine.">
      <div className="flex flex-col divide-y divide-line border border-line rounded-md overflow-hidden">
        {rows.map((r) => (
          <div key={r.weekday} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 bg-card">
            <label className="flex items-center gap-2.5 w-28 shrink-0 text-sm font-medium">
              <input type="checkbox" checked={r.enabled} onChange={(e) => setRow(r.weekday, { enabled: e.target.checked })} />
              {WEEKDAYS[r.weekday].slice(0, 3)}
            </label>
            {r.enabled ? (
              <div className="flex items-center gap-2 text-sm">
                <input
                  type="time"
                  step={1800}
                  className="input num h-8! w-auto!"
                  value={minToInput(r.open_min)}
                  onChange={(e) => setRow(r.weekday, { open_min: inputToMin(e.target.value) })}
                  aria-label={`${WEEKDAYS[r.weekday]} open`}
                />
                <span className="text-faint">–</span>
                <input
                  type="time"
                  step={1800}
                  className="input num h-8! w-auto!"
                  value={minToInput(r.close_min)}
                  onChange={(e) => setRow(r.weekday, { close_min: inputToMin(e.target.value) })}
                  aria-label={`${WEEKDAYS[r.weekday]} close`}
                />
              </div>
            ) : (
              <span className="text-sm text-faint">Closed</span>
            )}
          </div>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-3">
        <label className="block">
          <span className="label block mb-1">Slot step (min)</span>
          <input type="number" step={15} className="input num" value={gran} onChange={(e) => setGran(e.target.value)} />
        </label>
        <label className="block">
          <span className="label block mb-1">Min lead (min)</span>
          <input type="number" step={30} className="input num" value={lead} onChange={(e) => setLead(e.target.value)} />
        </label>
        <label className="block">
          <span className="label block mb-1">Buffer (min)</span>
          <input type="number" step={15} className="input num" value={buffer} onChange={(e) => setBuffer(e.target.value)} />
        </label>
      </div>
      <div className="mt-3">
        <SaveButton
          state={state}
          onClick={() =>
            run(async () => {
              const a = await saveWeeklyHours(rows);
              if (!a.ok) return a;
              return saveSettings({ slot_granularity_min: gran, min_lead_min: lead, buffer_min: buffer });
            })
          }
        />
      </div>
    </Section>
  );
}

function SplitSection({ settings }: { settings: Record<string, string> }) {
  const { state, run } = useSave();
  const [ceo, setCeo] = useState(settings.split_ceo_pct ?? "10");
  return (
    <Section
      title="Payout split"
      note="Each worker's cut lives on the Team page. Splits apply to money as it's collected — changing them only affects new payments."
    >
      <label className="block max-w-[160px]">
        <span className="label block mb-1">CEO (you) %</span>
        <input type="number" min={0} max={100} className="input num" value={ceo} onChange={(e) => setCeo(e.target.value)} />
      </label>
      <p className="text-dense mt-2 text-ink-2">
        Your personal draw off every payment; the business keeps whatever&apos;s left after the worker split and this.
      </p>
      <div className="mt-3">
        <SaveButton
          state={state}
          onClick={() =>
            run(async () =>
              Number(ceo || 0) > 100
                ? { ok: false as const, error: "Can't exceed 100%." }
                : saveSettings({ split_ceo_pct: ceo })
            )
          }
        />
      </div>
    </Section>
  );
}

function BlocksSection({ blocks }: { blocks: Block[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  return (
    <Section title="Blocked time" note="Upcoming blocks — also manageable straight from the calendar.">
      <div className="flex flex-col divide-y divide-line border border-line rounded-md overflow-hidden">
        {blocks.length === 0 && <p className="px-3 py-3 text-sm text-faint bg-card">Nothing blocked ahead.</p>}
        {blocks.map((b) => (
          <div key={b.id} className="flex items-center gap-3 px-3 py-2 bg-card">
            <p className="text-sm grow num">
              <span className="font-medium">{fmtDateShort(b.date)}</span> ·{" "}
              {b.start_min === 0 && b.end_min === 1440 ? "all day" : `${minToLabel(b.start_min)} – ${minToLabel(b.end_min)}`}
              {b.reason && <span className="text-faint"> · {b.reason}</span>}
            </p>
            <button
              className="btn btn-sm btn-danger"
              disabled={pending === b.id}
              onClick={async () => {
                setPending(b.id);
                await deleteBlock(b.id);
                setPending(null);
                router.refresh();
              }}
            >
              Remove
            </button>
          </div>
        ))}
      </div>
      <button className="btn btn-sm mt-3" onClick={() => setOpen(true)}>
        Block time
      </button>
      <BlockSheet open={open} onClose={() => setOpen(false)} defaultDate={todayYmd()} />
    </Section>
  );
}

function EmailSection({ emailFrom }: { emailFrom: string }) {
  const [state, setState] = useState<"idle" | "sending" | "sent" | string>("idle");
  return (
    <Section title="Email" note="Confirmation, update, and cancellation emails send through Resend. Templates live in code.">
      <p className="text-sm">
        From: <span className="font-medium num">{emailFrom}</span>
      </p>
      <div className="mt-3 flex items-center gap-2">
        <button
          className="btn btn-sm"
          disabled={state === "sending"}
          onClick={async () => {
            setState("sending");
            const res = await sendTestEmail();
            setState(res.ok ? "sent" : (res as { error?: string }).error ?? "Failed.");
          }}
        >
          {state === "sending" ? "Sending…" : "Send me a test email"}
        </button>
        {state === "sent" && <span className="text-sm text-ok">Sent — check your inbox.</span>}
        {state !== "idle" && state !== "sending" && state !== "sent" && <span className="text-sm text-bad">{state}</span>}
      </div>
    </Section>
  );
}

/** LARP: swap every number for the demo dataset (read-only) — for showing the app off. */
function LarpSwitch({ on }: { on: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <label className="mt-4 flex items-center justify-between gap-3 cursor-pointer select-none" title="">
      <span className="text-sm font-medium">LARP</span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label="LARP"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            await setLarp(!on);
            router.refresh();
          })
        }
        className={`relative inline-flex h-[31px] w-[51px] shrink-0 items-center rounded-full transition-colors duration-200 ${on ? "bg-ok" : "bg-line-2"}`}
      >
        <span className={`h-[27px] w-[27px] rounded-full bg-white shadow-[0_2px_4px_rgb(0_0_0/0.2)] transition-transform duration-200 ease-[var(--ease-out)] ${on ? "translate-x-[22px]" : "translate-x-[2px]"}`} />
      </button>
    </label>
  );
}

function AccountSection({ userEmail, larp }: { userEmail: string; larp: boolean }) {
  const supabase = createClient();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "saved" | string>("idle");
  return (
    <Section title="Account">
      <p className="text-sm">
        Signed in as <span className="font-medium">{userEmail}</span>
      </p>
      <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-sm">
        <input
          type="password"
          className="input"
          placeholder="New password"
          autoComplete="new-password"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
        />
        <input
          type="password"
          className="input"
          placeholder="Repeat it"
          autoComplete="new-password"
          value={pw2}
          onChange={(e) => setPw2(e.target.value)}
        />
      </div>
      <div className="mt-3 flex items-center gap-2">
        <button
          className="btn btn-sm"
          disabled={state === "saving" || pw.length === 0}
          onClick={async () => {
            if (pw !== pw2) return setState("Passwords don't match.");
            setState("saving");
            const res = await changePassword(pw);
            setState(res.ok ? "saved" : (res as { error?: string }).error ?? "Failed.");
            if (res.ok) {
              setPw("");
              setPw2("");
            }
          }}
        >
          {state === "saving" ? <Busy>Updating…</Busy> : "Change password"}
        </button>
        {state === "saved" && <span className="text-sm text-ok">Password updated.</span>}
        {state !== "idle" && state !== "saving" && state !== "saved" && <ErrorNote>{state}</ErrorNote>}
      </div>
      <button
        className="btn btn-sm btn-danger mt-4"
        onClick={async () => {
          await supabase.auth.signOut();
          window.location.href = "/login";
        }}
      >
        Sign out
      </button>
      <LarpSwitch on={larp} />
    </Section>
  );
}
