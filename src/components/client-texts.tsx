"use client";

// Customer pieces fed by the Mac text sync (scripts/client-texts): the "What we know" card Claude
// writes after each sync (only for customers with new texts), the conversation itself, and the
// "Sync texts now" bar. Owner-only (RLS + page gate).
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { applyMakeGood, markSuggestionSent, skipSuggestion, requestClientHelp, requestTextSync } from "@/lib/actions/texts";
import { money, smsHref, telHref } from "@/lib/format";
import { GOAL_LABEL, type Suggestion, type SuggestionGoal } from "@/lib/suggestions";
import { dateOfInstant, fmtDateLong, fmtDateShort, todayYmd } from "@/lib/time";
import type { CustomerInsight, CustomerContact, CustomerMessage, HelpResult, TextSyncRun } from "@/lib/types";
import { IconGift, IconMegaphone, IconCalendar, IconChats, IconCheckCircle, IconEquals, IconMessage, IconPhone, IconStar, IconWarning, IconWave, type IconComponent } from "./icons";
import { Busy, CopyButton, EmptyState, ErrorNote, LiveList, LiveRow, SectionLabel, Sheet } from "./ui";

const MOOD: Record<NonNullable<CustomerInsight["sentiment"]>, { label: string; cls: string; Icon: IconComponent }> = {
  happy: { label: "Going well", cls: "chip-ok", Icon: IconCheckCircle },
  neutral: { label: "Steady", cls: "", Icon: IconEquals },
  at_risk: { label: "Needs attention", cls: "chip-bad", Icon: IconWarning },
};

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
/** "11:39 AM" today, "Mon, Oct 19 11:39 AM" otherwise. */
const whenOf = (iso: string) => (dateOfInstant(iso) === todayYmd() ? timeOf(iso) : `${fmtDateShort(dateOfInstant(iso))} ${timeOf(iso)}`);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Last run status + "Sync texts now". The listener on Tyler's Mac picks the request up in
 *  seconds; this re-renders live as the run row changes (LiveRefresh). */
export function TextSyncBar({ run }: { run: TextSyncRun | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const age = run ? now - Date.parse(run.requested_at) : Infinity;
  const inFlight = !!run && (run.status === "pending" || run.status === "running") && age < 30 * 60_000;
  let status: React.ReactNode;
  if (!run) status = "Texts haven't synced yet.";
  else if (run.status === "pending") status = age > 3 * 60_000 ? "Waiting for your Mac. It syncs as soon as it's on and awake." : "Waiting for your Mac…";
  else if (run.status === "running") status = "Syncing texts and updating cards…";
  else if (run.status === "error") status = <span className="text-bad">Last sync failed ({whenOf(run.finished_at ?? run.requested_at)}): {run.error}</span>;
  else
    status = (
      <>
        Synced {whenOf(run.finished_at ?? run.requested_at)} · {plural(run.texts_synced ?? 0, "new text")} · {plural(run.cards_updated ?? 0, "card")} updated
        {run.error && <span className="text-warn"> · {run.error}</span>}
      </>
    );

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <p className="text-xs text-faint" aria-live="polite">
        {error ? <span className="text-bad">{error}</span> : status}
      </p>
      <button
        className="btn btn-sm"
        disabled={busy || inFlight}
        onClick={async () => {
          setError(null);
          setBusy(true);
          const res = await requestTextSync();
          setBusy(false);
          if (!res.ok) return setError(res.error);
          router.refresh();
        }}
      >
        {busy || inFlight ? <Busy>Syncing…</Busy> : "Sync texts now"}
      </button>
    </div>
  );
}

const GOAL_ICON: Record<SuggestionGoal, IconComponent> = { reply: IconChats, rebook: IconCalendar, review: IconStar, check_in: IconWave, call: IconPhone, referral: IconGift, offer: IconMegaphone };

/** Why this follow-up: glyph + word, never color alone. A reply owed or a call needed reads as
 *  needing attention. */
export function GoalChip({ goal }: { goal: SuggestionGoal }) {
  const Icon = GOAL_ICON[goal];
  return (
    <span className={`chip ${goal === "reply" || goal === "call" ? "chip-warn" : "chip-brand"} shrink-0`}>
      <Icon width={12} height={12} weight="bold" aria-hidden /> {GOAL_LABEL[goal]}
    </span>
  );
}

/** The drafted text, editable, one tap into Messages. */
export function SuggestionSheet({ s, onClose }: { s: Suggestion; onClose: () => void }) {
  const router = useRouter();
  const [text, setText] = useState(s.text);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [skipping, setSkipping] = useState(false);
  const [reason, setReason] = useState("");
  const first = s.name.split(/\s+/)[0];
  const isCall = s.goal === "call";
  return (
    <Sheet open onClose={onClose} title={`${isCall ? "Call" : "Text"} ${first}`}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <GoalChip goal={s.goal} />
          <Link href={`/customers/${s.customerId}`} className="link text-sm">
            {s.name}
          </Link>
        </div>
        {s.why && <p className="text-sm text-ink-2">{s.why}</p>}
        {isCall && <p className="note note-brand text-sm">A call would land better here. The text below is ready too if you&apos;d rather send it.</p>}
        <label className="block">
          <span className="label block mb-1.5">Message (edit before sending)</span>
          <textarea className="textarea text-md" rows={6} value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <div className="flex flex-wrap gap-2">
          {!s.phone ? (
            <p className="note text-sm">No phone number on file. Copy it instead.</p>
          ) : (
            <>
              {isCall && (
                <a className="btn btn-primary" href={telHref(s.phone)}>
                  <IconPhone width={16} height={16} /> Call {first}
                </a>
              )}
              <a className={isCall ? "btn" : "btn btn-primary"} href={`${smsHref(s.phone)}&body=${encodeURIComponent(text)}`}>
                <IconMessage width={16} height={16} /> Open in Messages
              </a>
            </>
          )}
          <CopyButton text={text} label="Copy" className="btn" />
        </div>
        <ErrorNote>{error}</ErrorNote>
        <button
          className="btn h-11"
          disabled={pending}
          onClick={async () => {
            setError(null);
            setPending(true);
            const res = await markSuggestionSent(s.customerId, s.goal);
            setPending(false);
            if (!res.ok) return setError(res.error);
            onClose();
            router.refresh();
          }}
        >
          {pending ? <Busy>Saving…</Busy> : isCall ? "Mark as done" : "Mark as sent"}
        </button>
        <p className="text-xs text-faint">
          {isCall ? "Call them or send the text, then mark it done." : "Sent it from your phone? The next sync sees it and clears this on its own."}
        </p>
        {skipping ? (
          <div className="flex flex-col gap-2 border-t border-line pt-4">
            <label className="block">
              <span className="label block mb-1.5">Why not? (optional)</span>
              <input
                className="input"
                autoFocus
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={`Saved to ${first}'s profile so the next draft knows`}
              />
            </label>
            <div className="flex gap-2">
              <button
                className="btn"
                disabled={pending}
                onClick={async () => {
                  setError(null);
                  setPending(true);
                  const res = await skipSuggestion(s.customerId, s.goal, reason);
                  setPending(false);
                  if (!res.ok) return setError(res.error);
                  onClose();
                  router.refresh();
                }}
              >
                {pending ? <Busy>Saving…</Busy> : "Skip this one"}
              </button>
              <button className="btn btn-ghost" disabled={pending} onClick={() => setSkipping(false)}>
                Keep it
              </button>
            </div>
          </div>
        ) : (
          <button className="btn btn-ghost self-start text-ink-2" onClick={() => setSkipping(true)}>
            Don&apos;t {isCall ? "call" : "send this"}
          </button>
        )}
      </div>
    </Sheet>
  );
}

/** Today: prepped follow-ups that fit right now, most urgent first — a drafted text, or a call
 *  with notes on what to cover. */
export function TextsToSendCard({ suggestions }: { suggestions: Suggestion[] }) {
  const [open, setOpen] = useState<Suggestion | null>(null);
  const [showAll, setShowAll] = useState(false);
  if (suggestions.length === 0) return null;
  const shown = showAll ? suggestions : suggestions.slice(0, 6);
  return (
    <section className="mt-8">
      <SectionLabel trailing={suggestions.length}>Follow-ups</SectionLabel>
      <div className="stagger card divide-y divide-line overflow-hidden">
        <LiveList>
        {shown.map((s) => (
          <LiveRow key={s.customerId}>
          <button type="button" className="row row-link w-full text-left" onClick={() => setOpen(s)}>
            <span className="min-w-0 grow">
              <span className="flex items-center gap-2">
                <span className="text-sm font-medium truncate">{s.name}</span>
                <GoalChip goal={s.goal} />
              </span>
              {s.why && <span className="block text-xs text-faint truncate">{s.why}</span>}
            </span>
            {s.goal === "call" ? (
              <IconPhone width={16} height={16} className="shrink-0 text-faint" aria-hidden />
            ) : (
              <IconMessage width={16} height={16} className="shrink-0 text-faint" aria-hidden />
            )}
          </button>
          </LiveRow>
        ))}
        </LiveList>
        {suggestions.length > shown.length && (
          <button className="row-more" onClick={() => setShowAll(true)}>
            Show all {suggestions.length}
          </button>
        )}
      </div>
      {open && <SuggestionSheet s={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

export function InsightCard({ insight, suggestion }: { insight: CustomerInsight; suggestion?: Suggestion | null }) {
  const [sending, setSending] = useState(false);
  const mood = insight.sentiment ? MOOD[insight.sentiment] : null;
  return (
    <section>
      <SectionLabel trailing={`from ${insight.message_count} texts · ${fmtDateShort(dateOfInstant(insight.updated_at))}`}>What we know</SectionLabel>
      <div className="card divide-y divide-line">
        <div className="px-4 py-3 flex flex-col gap-2">
          {mood && (
            <span className={`chip ${mood.cls} self-start`}>
              <mood.Icon width={12} height={12} weight="bold" aria-hidden /> {mood.label}
            </span>
          )}
          {insight.summary && <p className="text-md">{insight.summary}</p>}
        </div>
        {insight.facts.length > 0 && (
          <dl className="px-4 py-3 grid grid-cols-[minmax(6rem,9rem)_1fr] gap-x-3 gap-y-1.5 text-sm">
            {insight.facts.map((f, i) => (
              <div key={i} className="contents">
                <dt className="text-faint">{f.label}</dt>
                <dd>{f.value}</dd>
              </div>
            ))}
          </dl>
        )}
        {insight.open_items.length > 0 && (
          <div className="px-4 py-3">
            <p className="label mb-1.5">Open asks</p>
            <ul className="flex flex-col gap-1.5 text-sm">
              {insight.open_items.map((o, i) => (
                <li key={i} className="flex items-baseline justify-between gap-3">
                  <span>{o.text}</span>
                  {/^\d{4}-\d{2}-\d{2}$/.test(o.since) && <span className="text-xs text-faint num shrink-0">{fmtDateShort(o.since)}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
        {insight.next_step && (
          <div className="px-4 py-3">
            <p className="note note-brand text-sm">
              <span className="font-semibold">Next:</span> {insight.next_step}
            </p>
          </div>
        )}
        {suggestion && (
          <div className="px-4 py-3 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <p className="label">Suggested text</p>
              <GoalChip goal={suggestion.goal} />
            </div>
            <p className="well px-3.5 py-3 text-sm whitespace-pre-wrap">{suggestion.text}</p>
            <button className="btn self-start" onClick={() => setSending(true)}>
              <IconMessage width={16} height={16} /> Review and send
            </button>
          </div>
        )}
      </div>
      {sending && suggestion && <SuggestionSheet s={suggestion} onClose={() => setSending(false)} />}
    </section>
  );
}

/** "Handle an issue": Tyler says what's going on (a reschedule, a complaint, an odd ask); his Mac
 *  syncs texts and drafts a short reply in his voice from the client's thread, visits, plan and
 *  balance (scripts/client-texts/help.mjs). On us → the draft offers the make-good credit, added
 *  here with one tap. The run row updates live, so the sheet fills in by itself. */
export function HelpSheet({ customerId, name, phone, run, credit, onClose }: { customerId: string; name: string; phone: string | null; run: TextSyncRun | null; credit: number; onClose: () => void }) {
  const router = useRouter();
  const first = name.split(/\s+/)[0];
  const [ask, setAsk] = useState(run?.ask ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);

  const age = run ? now - Date.parse(run.requested_at) : Infinity;
  const inFlight = !!run && (run.status === "pending" || run.status === "running") && age < 30 * 60_000;
  const result = run?.status === "done" ? run.result : null;

  return (
    <Sheet open onClose={onClose} title={`Handle an issue with ${first}`}>
      <div className="flex flex-col gap-4">
        <label className="block">
          <span className="label block mb-1.5">What&apos;s going on?</span>
          <textarea
            className="textarea text-md"
            rows={3}
            value={ask}
            onChange={(e) => setAsk(e.target.value)}
            placeholder="e.g. Gabe's out Thursday, moving her to Friday 10am"
          />
        </label>
        <p className="text-xs text-faint">
          Syncs your texts first, then drafts a reply in your voice from their texts, visits, plan and balance.
          {credit > 0 && ` If it's on us, it offers ${money(credit)} off their next visit.`}
        </p>
        <button
          className={result ? "btn" : "btn btn-primary"}
          disabled={busy || inFlight}
          onClick={async () => {
            setError(null);
            setBusy(true);
            const res = await requestClientHelp(customerId, ask);
            setBusy(false);
            if (!res.ok) return setError(res.error);
            router.refresh();
          }}
        >
          {busy || inFlight ? <Busy>Drafting…</Busy> : result ? "Draft again" : "Draft a reply"}
        </button>
        {inFlight && (
          <p className="text-xs text-faint" aria-live="polite">
            {run!.status === "pending" && age > 3 * 60_000 ? "Waiting for your Mac. It drafts as soon as it's on and awake." : "Syncing texts and drafting, usually under a minute."}
          </p>
        )}
        <ErrorNote>{error ?? (run?.status === "error" ? `That draft failed: ${run.error}. Try again.` : null)}</ErrorNote>
        {result && run && <HelpDraft key={run.id} runId={run.id} result={result} first={first} phone={phone} />}
      </div>
    </Sheet>
  );
}

function HelpDraft({ runId, result, first, phone }: { runId: string; result: HelpResult; first: string; phone: string | null }) {
  const router = useRouter();
  const [text, setText] = useState(result.text);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-3 border-t border-line pt-4">
      <label className="block">
        <span className="label block mb-1.5">Reply to {first} (edit before sending)</span>
        <textarea className="textarea text-md" rows={4} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      {result.credit > 0 && (
        <div className="note note-brand text-sm flex flex-wrap items-center justify-between gap-2">
          <span>It&apos;s on us, so the text offers {money(result.credit)} off their next visit.</span>
          {result.credit_applied_at ? (
            <span className="chip chip-ok">
              <IconCheckCircle width={12} height={12} weight="fill" aria-hidden /> Credit added
            </span>
          ) : (
            <button
              className="btn btn-sm"
              disabled={pending}
              onClick={async () => {
                setError(null);
                setPending(true);
                const res = await applyMakeGood(runId);
                setPending(false);
                if (!res.ok) return setError(res.error);
                router.refresh();
              }}
            >
              {pending ? <Busy>Adding…</Busy> : `Add ${money(result.credit)} credit`}
            </button>
          )}
        </div>
      )}
      <ErrorNote>{error}</ErrorNote>
      {result.notes.length > 0 && (
        <div>
          <p className="label mb-1.5">Heads up</p>
          <ul className="flex flex-col gap-1.5 text-sm list-disc pl-5">
            {result.notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {phone ? (
          <a className="btn btn-primary" href={`${smsHref(phone)}&body=${encodeURIComponent(text)}`}>
            <IconMessage width={16} height={16} /> Open in Messages
          </a>
        ) : (
          <p className="note text-sm">No phone number on file. Copy it instead.</p>
        )}
        <CopyButton text={text} label="Copy" className="btn" />
      </div>
    </div>
  );
}

/** The thread, oldest at top, opening scrolled to the newest message. */
export function TextThread({ messages, hasPhone, run, contacts = [] }: { messages: CustomerMessage[]; hasPhone: boolean; run: TextSyncRun | null; contacts?: CustomerContact[] }) {
  // Two people text about the same cars: say whose thread each text is from.
  const who = new Map(contacts.map((c) => [c.id, c.name.split(/\s+/)[0]]));
  const scroller = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  if (messages.length === 0) {
    return (
      <div className="flex flex-col gap-3">
        <TextSyncBar run={run} />
        <EmptyState
          icon={<IconChats width={20} height={20} />}
          title={hasPhone ? "No texts with this customer yet." : "No phone number on file."}
          hint={
            hasPhone
              ? "Their one-on-one texts with you show up here after the next sync. Only threads with CRM customers are copied from your Mac."
              : "Add their phone number and their text thread will sync here."
          }
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <TextSyncBar run={run} />
      <div ref={scroller} className="card max-h-[70vh] overflow-y-auto overscroll-contain px-3 py-3 flex flex-col gap-1.5">
        {messages.map((m, i) => {
          const d = dateOfInstant(m.sent_at);
          const sep = i === 0 || dateOfInstant(messages[i - 1].sent_at) !== d;
          return (
            <div key={m.id} className="flex flex-col">
              {sep && <p className="label text-center my-2">{fmtDateLong(d)}</p>}
              <div className={`max-w-[80%] ${m.from_me ? "self-end items-end" : "self-start items-start"} flex flex-col`}>
                <p
                  className={`rounded-xl px-3 py-2 text-sm whitespace-pre-wrap wrap-break-word ${m.from_me ? "bg-brand text-white" : "bg-muted text-ink"}`}
                >
                  {m.body ?? <span className="italic">Photo or file</span>}
                  {m.body && m.has_attachment && <span className="block mt-1 text-xs italic opacity-80">+ photo or file</span>}
                </p>
                <span className="mt-0.5 text-xs text-faint num">
                  {m.contact_id && who.has(m.contact_id) ? `${m.from_me ? "to " : ""}${who.get(m.contact_id)} · ` : ""}
                  {timeOf(m.sent_at)}
                </span>
              </div>
            </div>
          );
        })}
      </div>
      <p className="text-xs text-faint">
        {messages.length >= 300 ? "Latest 300 texts. " : ""}Syncs every night and whenever you tap Sync. The card above updates only when there are new texts.
      </p>
    </div>
  );
}
