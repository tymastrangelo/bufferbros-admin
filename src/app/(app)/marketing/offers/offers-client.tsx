"use client";

// Marketing → Offers: every seasonal offer, which one is live, and one sheet per offer that edits
// everything the website shows about it (HIG sheets.md: one task per sheet; toggles.md: switches
// only in list rows). Rules live in src/lib/offers.ts; the actions re-check them.
import { useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition, type ReactNode } from "react";
import {
  IconCalendarCheck,
  IconCopy,
  IconHourglass,
  IconPause,
  IconPlay,
  IconPlus,
  IconTag,
  IconTrash,
  IconWarning,
  type IconComponent,
} from "@/components/icons";
import { Busy, ConfirmPanel, EmptyState, ErrorNote, Field, SectionLabel, Sheet } from "@/components/ui";
import { deleteOffer, saveOffer, setOfferActive } from "@/lib/actions/offers";
import {
  effectivePlanDiscountPct,
  fillTokens,
  fmtMonthDay,
  isLive,
  liveOffer,
  offerStatus,
  SOFT_LIMITS,
  type Offer,
  type OfferFields,
  type OfferStatus,
} from "@/lib/offers";
import { atNoonUTC } from "@/lib/time";

const STATUS_ICON: Record<OfferStatus, IconComponent> = { live: IconPlay, scheduled: IconHourglass, ended: IconCalendarCheck, off: IconPause };
const STATUS_TONE: Record<OfferStatus, string> = { live: "chip-ok", scheduled: "chip-brand", ended: "", off: "" };
const RANK: Record<OfferStatus, number> = { live: 0, scheduled: 1, off: 2, ended: 3 };

const fmtFull = (ymd: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }).format(atNoonUTC(ymd));
const runLabel = (o: Pick<Offer, "starts_on" | "ends_on">) => (o.starts_on ? `${fmtMonthDay(o.starts_on)} to ${fmtFull(o.ends_on)}` : `Until ${fmtFull(o.ends_on)}`);

/** Status in words + glyph + tone, so it never rides on color alone (color.md › Inclusive color). */
function OfferChip({ offer, today }: { offer: Pick<Offer, "active" | "starts_on" | "ends_on">; today: string }) {
  const { status, label } = offerStatus(offer, today);
  const Icon = STATUS_ICON[status];
  return (
    <span className={`chip ${STATUS_TONE[status]} shrink-0`}>
      <Icon width={12} height={12} weight={status === "live" ? "fill" : "bold"} aria-hidden />
      {label}
    </span>
  );
}

// ── Draft: what the sheet edits (inputs hold strings) ─────────────────────────

const TEXT_KEYS = [
  "name",
  "starts_on",
  "ends_on",
  "headline",
  "strip_text",
  "strip_text_short",
  "link_href",
  "plans_note",
  "popup_body",
  "popup_button",
  "push_brief",
  "pct",
] as const;
type TextKey = (typeof TEXT_KEYS)[number];
type Draft = Record<TextKey, string> & { active: boolean; popup_on: boolean; snow: boolean; pauses_welcome: boolean };

const BLANK: Draft = {
  ...(Object.fromEntries(TEXT_KEYS.map((k) => [k, ""])) as Record<TextKey, string>),
  link_href: "/packages#plans",
  popup_button: "Book my first detail",
  active: false,
  popup_on: true,
  snow: false,
  pauses_welcome: true,
};

function toDraft(o: Offer): Draft {
  return {
    name: o.name,
    starts_on: o.starts_on ?? "",
    ends_on: o.ends_on,
    headline: o.headline,
    strip_text: o.strip_text ?? "",
    strip_text_short: o.strip_text_short ?? "",
    link_href: o.link_href,
    plans_note: o.plans_note ?? "",
    popup_body: o.popup_body ?? "",
    popup_button: o.popup_button ?? "",
    push_brief: o.push_brief ?? "",
    pct: o.plan_discount_pct == null ? "" : String(o.plan_discount_pct),
    active: o.active,
    popup_on: o.popup_on,
    snow: o.snow,
    pauses_welcome: o.pauses_welcome,
  };
}

function toFields(d: Draft): OfferFields {
  return {
    name: d.name,
    active: d.active,
    starts_on: d.starts_on || null,
    ends_on: d.ends_on,
    headline: d.headline,
    strip_text: d.strip_text,
    strip_text_short: d.strip_text_short,
    link_href: d.link_href,
    plans_note: d.plans_note,
    popup_on: d.popup_on,
    popup_body: d.popup_body,
    popup_button: d.popup_button,
    plan_discount_pct: d.pct.trim() === "" ? null : Number(d.pct),
    snow: d.snow,
    pauses_welcome: d.pauses_welcome,
    push_brief: d.push_brief,
  };
}

type Editing = { key: string; offer: Offer | null; seed: Draft };
let seq = 0;

// ── List ─────────────────────────────────────────────────────────────────────

export function OffersClient({ offers, basePct, today, openId }: { offers: Offer[]; basePct: number; today: string; openId: string | null }) {
  const [edit, setEdit] = useState<Editing | null>(() => {
    const o = openId ? offers.find((x) => x.id === openId) : null;
    return o ? { key: o.id, offer: o, seed: toDraft(o) } : null;
  });
  const [error, setError] = useState<string | null>(null);
  const [toggling, startToggle] = useTransition();
  const [shown, setShown] = useOptimistic(offers, (list, p: { id: string; active: boolean }) => list.map((o) => (o.id === p.id ? { ...o, active: p.active } : o)));

  const sorted = [...shown].sort(
    (a, b) => RANK[offerStatus(a, today).status] - RANK[offerStatus(b, today).status] || b.ends_on.localeCompare(a.ends_on)
  );
  const live = liveOffer(offers, today);
  const effective = effectivePlanDiscountPct(live, basePct);
  const openNew = (seed: Draft = BLANK) => setEdit({ key: `new-${++seq}`, offer: null, seed });

  function toggle(o: Offer, active: boolean) {
    setError(null);
    startToggle(async () => {
      setShown({ id: o.id, active });
      const res = await setOfferActive(o.id, active);
      if (!res.ok) setError(res.error);
    });
  }

  return (
    <div className="mt-5 flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-2">
          {live ? (
            <>
              {live.name} is live through {fmtMonthDay(live.ends_on)}. New plans get <span className="num font-medium text-ink">{effective}%</span> off the first
              detail.
            </>
          ) : (
            <>
              No offer is live. New plans get the base <span className="num font-medium text-ink">{basePct}%</span> off the first detail.
            </>
          )}
        </p>
        {offers.length > 0 && (
          <button className="btn btn-primary" onClick={() => openNew()}>
            <IconPlus width={16} height={16} /> New offer
          </button>
        )}
      </div>

      <ErrorNote>{error}</ErrorNote>

      {offers.length === 0 ? (
        <EmptyState
          icon={<IconTag width={20} height={20} />}
          title="No offers yet."
          hint="An offer is a seasonal push, like a holiday plan discount. It sets the website's strip, popup and plans line, the plan discount, and what follow-up texts promote."
          action={
            <button className="btn btn-primary" onClick={() => openNew()}>
              New offer
            </button>
          }
        />
      ) : (
        <div className="card divide-y divide-line">
          {sorted.map((o) => (
            // One tap target (the stretched button) plus the switch sitting above it (toggles.md › Mobile).
            <div key={o.id} className="row row-link relative">
              <button type="button" className="min-w-0 grow text-left after:absolute after:inset-0" onClick={() => setEdit({ key: o.id, offer: o, seed: toDraft(o) })}>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="min-w-0 truncate text-md font-medium">{o.name}</span>
                  <OfferChip offer={o} today={today} />
                </span>
                <span className="mt-0.5 block truncate text-dense text-ink-2">
                  {runLabel(o)} · {o.plan_discount_pct == null ? `base ${basePct}%` : `${o.plan_discount_pct}%`} off first detail
                </span>
              </button>
              <label className="relative z-10 -my-2 -mr-2 grid min-h-11 min-w-11 cursor-pointer place-items-center">
                <input type="checkbox" role="switch" aria-label={o.name} checked={o.active} disabled={toggling} onChange={(e) => toggle(o, e.target.checked)} />
              </label>
            </div>
          ))}
        </div>
      )}

      {edit && (
        <OfferSheet
          key={edit.key}
          offer={edit.offer}
          seed={edit.seed}
          basePct={basePct}
          today={today}
          onClose={() => setEdit(null)}
          onDuplicate={(d) => openNew({ ...d, name: `${d.name} copy`, active: false, starts_on: "", ends_on: "" })}
        />
      )}
    </div>
  );
}

// ── Sheet ────────────────────────────────────────────────────────────────────

function SwitchRow({ title, hint, checked, onChange }: { title: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="row cursor-pointer justify-between">
      <span className="min-w-0">
        <span className="block text-sm font-medium">{title}</span>
        <span className="block text-xs text-ink-2">{hint}</span>
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

function Over({ n, limit, what }: { n: number; limit: number; what: string }) {
  if (n <= limit) return null;
  return (
    <span className="mt-1.5 flex items-start gap-1.5 text-xs text-warn">
      <IconWarning width={14} height={14} className="mt-px shrink-0" aria-hidden />
      {n} characters. Past about {limit} it {what}.
    </span>
  );
}

function PreviewRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="px-4 py-3">
      <p className="label mb-1">{label}</p>
      <div className="text-sm text-ink">{children}</div>
    </div>
  );
}

function OfferSheet({
  offer,
  seed,
  basePct,
  today,
  onClose,
  onDuplicate,
}: {
  offer: Offer | null;
  seed: Draft;
  basePct: number;
  today: string;
  onClose: () => void;
  onDuplicate: (d: Draft) => void;
}) {
  const router = useRouter();
  const [d, setD] = useState<Draft>(seed);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<"save" | "delete" | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));

  // {pct}/{ends} chips insert into whichever text box was focused last, at its cursor.
  const [target, setTarget] = useState<{ key: TextKey; el: HTMLInputElement | HTMLTextAreaElement } | null>(null);
  const bind = (k: TextKey) => ({
    value: d[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(k, e.target.value),
  });
  /** A box the {pct}/{ends} chips can write into. */
  const text = (k: TextKey) => ({
    ...bind(k),
    onFocus: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => setTarget({ key: k, el: e.currentTarget }),
  });
  function insert(token: string) {
    if (!target) return;
    const { key, el } = target;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? start;
    set(key, el.value.slice(0, start) + token + el.value.slice(end));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  }

  const typedPct = d.pct.trim() === "" ? null : Number(d.pct);
  const pct = typedPct != null && Number.isFinite(typedPct) ? typedPct : basePct;
  const fill = (s: string) => fillTokens(s, pct, d.ends_on || null);
  const headline = fill(d.headline).trim();
  const phoneLine = fill(d.strip_text_short).trim() || headline;
  const liveNow = !!offer && isLive(offer, today);
  const draftStatus = d.ends_on ? offerStatus({ active: d.active, starts_on: d.starts_on || null, ends_on: d.ends_on }, today) : null;
  const onHint = !d.active
    ? "Off. Nothing about it shows on the site."
    : !draftStatus
      ? "Shows on the site once it has an end date."
      : draftStatus.status === "live"
        ? `Live now. Shows on the site through ${fmtMonthDay(d.ends_on)}.`
        : draftStatus.status === "scheduled"
          ? `Scheduled. Shows on the site ${fmtMonthDay(d.starts_on)} through ${fmtMonthDay(d.ends_on)}.`
          : "The end date has passed, so nothing shows.";

  async function save() {
    setError(null);
    setPending("save");
    const res = await saveOffer(toFields(d), offer?.id);
    setPending(null);
    if (!res.ok) return setError(res.error);
    onClose();
    router.refresh();
  }

  async function remove() {
    if (!offer) return;
    setPending("delete");
    const res = await deleteOffer(offer.id);
    setPending(null);
    if (!res.ok) {
      setConfirmDelete(false);
      return setError(res.error);
    }
    onClose();
    router.refresh();
  }

  const tokenChips = (
    <div className="flex flex-wrap items-center gap-2">
      {["{pct}", "{ends}"].map((t) => (
        <button
          key={t}
          type="button"
          className="chip num disabled:opacity-50"
          disabled={!target}
          onMouseDown={(e) => e.preventDefault()} // keep the cursor in the text box
          onClick={() => insert(t)}
        >
          {t}
        </button>
      ))}
      <span className="text-xs text-faint">
        {`Tap a text box, then a chip to drop it in at the cursor. {pct} shows the discount (${pct}), {ends} the end date${d.ends_on ? ` (${fmtMonthDay(d.ends_on)})` : ""}.`}
      </span>
    </div>
  );

  return (
    <Sheet open onClose={onClose} title={offer?.name ?? "New offer"} wide>
      <div className="flex flex-col gap-7">
        <section className="flex flex-col gap-4">
          <SectionLabel>Basics</SectionLabel>
          <Field label="Name" hint="Only you see this.">
            <input className="input" {...bind("name")} placeholder="Holiday 2026" autoFocus={!offer} />
          </Field>
          <div className="card divide-y divide-line">
            <SwitchRow title="Show this offer" hint={onHint} checked={d.active} onChange={(v) => set("active", v)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Starts" hint="Optional. Blank starts as soon as it's on.">
              <input type="date" className="input num" {...bind("starts_on")} />
            </Field>
            <Field label="Ends" hint="Last day it shows, Florida time.">
              <input type="date" className="input num" {...bind("ends_on")} />
            </Field>
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <SectionLabel>What it gives</SectionLabel>
          <Field
            label="First plan detail discount"
            hint={`Replaces the base ${basePct}% from Settings while this is live. Leave blank to keep ${basePct}%.`}
          >
            <div className="relative max-w-40">
              <input type="number" inputMode="decimal" min={0} max={100} className="input num pr-8" {...bind("pct")} placeholder={String(basePct)} />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-faint">%</span>
            </div>
          </Field>
          <div className="card divide-y divide-line">
            <SwitchRow
              title="Pause the 5% welcome code"
              hint="The email popup stops offering WELCOME5 while this is live, so the two never stack."
              checked={d.pauses_welcome}
              onChange={(v) => set("pauses_welcome", v)}
            />
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <SectionLabel>On the website</SectionLabel>
          {tokenChips}
          <Field label="Headline" hint={headline.length > SOFT_LIMITS.headline ? undefined : "Leads the strip and the popup. Aim for 45 characters or fewer."}>
            <input className="input" {...text("headline")} placeholder="Ring in the new year with a clean car" />
            <Over n={headline.length} limit={SOFT_LIMITS.headline} what="runs long in the strip and popup" />
          </Field>
          <Field label="Strip sentence" hint="Follows the headline in the strip above the menu, on computers.">
            <input className="input" {...text("strip_text")} placeholder="Start a plan by {ends} and your first detail is {pct}% off." />
          </Field>
          <Field
            label="Strip line on phones"
            hint={phoneLine.length > SOFT_LIMITS.strip_text_short ? undefined : "The one line phones show in the strip. Blank shows the headline."}
          >
            <input className="input" {...text("strip_text_short")} placeholder="{pct}% off your first detail with a plan. Ends {ends}." />
            <Over n={phoneLine.length} limit={SOFT_LIMITS.strip_text_short} what="wraps to two lines on phones" />
          </Field>
          <Field label="Where it links" hint="A page on the site, starting with /. The strip and the popup button go here.">
            <input className="input" {...bind("link_href")} placeholder="/packages#plans" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
          </Field>
          <Field label="Plans line" hint="Shown in the plans sections of the site. Blank shows nothing there.">
            <input className="input" {...text("plans_note")} placeholder="Start a plan by {ends} and the first detail is {pct}% off." />
          </Field>
          <div className="card divide-y divide-line">
            <SwitchRow title="Popup" hint="Opens once per visitor with the headline, the text below and a button." checked={d.popup_on} onChange={(v) => set("popup_on", v)} />
          </div>
          {d.popup_on && (
            <>
              <Field label="Popup text">
                <textarea className="textarea" rows={3} {...text("popup_body")} placeholder="Start a maintenance plan by {ends} and your first detail is {pct}% off." />
              </Field>
              <Field label="Popup button" hint="Say what happens when they tap it.">
                <input className="input" {...text("popup_button")} placeholder="Book my first detail" />
              </Field>
            </>
          )}
          <div className="card divide-y divide-line">
            <SwitchRow title="Snow" hint="Light snowfall over the home page photo." checked={d.snow} onChange={(v) => set("snow", v)} />
          </div>
        </section>

        <section>
          <SectionLabel trailing="as it reads on the site">Preview</SectionLabel>
          <div className="card divide-y divide-line">
            <PreviewRow label="Strip on computers">
              {headline ? <span className="font-semibold">{/[.!?]$/.test(headline) ? headline : `${headline}.`}</span> : <span className="text-faint">Add a headline</span>}{" "}
              {fill(d.strip_text)}
            </PreviewRow>
            <PreviewRow label="Strip on phones">{phoneLine || <span className="text-faint">Add a headline</span>}</PreviewRow>
            <PreviewRow label="Plans line">{fill(d.plans_note).trim() || <span className="text-faint">Not shown</span>}</PreviewRow>
            <PreviewRow label="Popup">
              {d.popup_on ? (
                <>
                  <p className="h-card">{headline || <span className="text-faint">Add a headline</span>}</p>
                  {d.popup_body.trim() && <p className="mt-1 text-ink-2">{fill(d.popup_body)}</p>}
                  <p className="mt-2 flex flex-wrap items-center gap-2">
                    <span className="chip chip-brand">{fill(d.popup_button).trim() || "Add a button label"}</span>
                    <span className="text-xs text-faint">goes to {d.link_href || "/"}</span>
                  </p>
                </>
              ) : (
                <span className="text-faint">Off</span>
              )}
            </PreviewRow>
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <SectionLabel>Follow-up texts</SectionLabel>
          {tokenChips}
          <Field
            label="What follow-up texts promote"
            hint="The follow-up drafter reads this while the offer is live and works it in where it fits. Say what to promote, to whom, and the exact terms. Only what's written here gets promised."
          >
            <textarea className="textarea min-h-40" {...text("push_brief")} placeholder="Start a plan by {ends} and the first detail is {pct}% off. For past clients who aren't on a plan…" />
          </Field>
        </section>

        <section className="flex flex-col gap-3">
          <ErrorNote>{error}</ErrorNote>
          <button className="btn btn-primary h-11" disabled={!!pending} onClick={save}>
            {pending === "save" ? <Busy>Saving…</Busy> : "Save offer"}
          </button>
          {offer &&
            (confirmDelete ? (
              <ConfirmPanel
                title={`Delete ${offer.name}?`}
                consequence={
                  offerStatus(offer, today).status === "scheduled"
                    ? `It comes off this list for good and won't start on ${fmtMonthDay(offer.starts_on!)}.`
                    : "It comes off this list for good. The site isn't showing it, so nothing there changes."
                }
                confirmLabel="Delete offer"
                busyLabel="Deleting…"
                destructive
                pending={pending === "delete"}
                onConfirm={remove}
                onCancel={() => setConfirmDelete(false)}
              />
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="btn" disabled={!!pending} onClick={() => onDuplicate(d)}>
                    <IconCopy width={16} height={16} /> Duplicate
                  </button>
                  {!liveNow && (
                    <button type="button" className="btn btn-danger" disabled={!!pending} onClick={() => setConfirmDelete(true)}>
                      <IconTrash width={16} height={16} /> Delete offer
                    </button>
                  )}
                </div>
                <p className="text-xs text-faint">
                  Duplicate starts a new offer from this one, off and without dates, ready for next season.
                  {liveNow && " A live offer can't be deleted: turn it off and save first."}
                </p>
              </>
            ))}
        </section>
      </div>
    </Sheet>
  );
}
