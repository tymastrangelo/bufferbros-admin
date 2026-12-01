// Row types mirroring supabase/migrations/0001_init.sql.
// After the Supabase project exists you can regenerate with:
//   supabase gen types typescript --project-id <ref> > src/lib/database.types.ts
// ponytail: hand-written rows instead of generated Database<> generics — same safety
// for a 12-table schema, zero build-time dependency on a live project.

export type SizeId = "sedan" | "midsize" | "large";
export type AppointmentStatus = "pending" | "scheduled" | "completed" | "cancelled" | "no_show";
export type AppointmentSource = "web" | "manual" | "recurring";
export type PlanStatus = "active" | "paused" | "ended";
export type PlanCadence = "weekly" | "biweekly" | "monthly" | "custom";
export type PaymentMethod = "cash" | "zelle" | "venmo" | "card" | "check" | "other";
export type OutreachStatus = "active" | "seasonal" | "declined" | "do_not_contact";
export type OutreachOutcome =
  | "booked"
  | "follow_up"
  | "seasonal"
  | "declined"
  | "no_answer"
  | "asked_review"
  | "left_review"
  | "note";
export type EntryKind = "charge" | "payment" | "credit" | "refund" | "discount";

export interface Addon {
  id: string;
  name: string;
  price: number;
}

export interface Customer {
  id: string;
  created_at: string;
  name: string;
  phone: string | null;
  email: string | null;
  addresses: { label: string; address: string }[];
  notes: string | null;
  tags: string[];
  source: string | null;
  archived: boolean;
  /** On: the complete-job flow defaults to emailing a Stripe payment link. */
  stripe_payments: boolean;
  outreach_status: OutreachStatus;
  /** Seasonal/declined/snoozed clients resurface on Today from this date. */
  resume_on: string | null;
  last_contacted_on: string | null;
  review_asked_on: string | null;
  review_left_on: string | null;
  /** Customer who referred this one. */
  referred_by: string | null;
  /** Set once the one-shot referral credit has been paid to both sides. */
  referral_credited_at: string | null;
  /** Marketing channel they found us through (null = derive from their first booking). */
  acquired_via: ChannelId | null;
  acquired_campaign_id: string | null;
  /** Gate code, parking, water/power — shows on every job for this customer. */
  site_notes: string | null;
}

export interface OutreachLog {
  id: string;
  created_at: string;
  customer_id: string;
  occurred_on: string;
  outcome: OutreachOutcome;
  note: string | null;
}

export const OUTREACH_STATUSES: { id: OutreachStatus; label: string }[] = [
  { id: "active", label: "Active" },
  { id: "seasonal", label: "Seasonal" },
  { id: "declined", label: "Not interested" },
  { id: "do_not_contact", label: "Do not contact" },
];

export const OUTREACH_OUTCOMES: { id: OutreachOutcome; label: string }[] = [
  { id: "booked", label: "Booked a detail" },
  { id: "follow_up", label: "Follow up later" },
  { id: "seasonal", label: "Back next season" },
  { id: "declined", label: "Not interested" },
  { id: "no_answer", label: "No answer" },
  { id: "asked_review", label: "Asked for a review" },
  { id: "left_review", label: "Left a review" },
  { id: "note", label: "Just a note" },
];

export interface Vehicle {
  id: string;
  customer_id: string;
  size_id: SizeId;
  /** Boats are priced per foot (length_ft) instead of by size. */
  kind: "car" | "boat";
  length_ft: number | null;
  make: string | null;
  model: string | null;
  year: number | null;
  color: string | null;
  plate: string | null;
  notes: string | null;
}

export interface Employee {
  id: string;
  created_at: string;
  user_id: string | null;
  name: string;
  email: string | null;
  /** % of collected revenue on this employee's jobs. */
  split_pct: number;
  /** Secret .ics address of their other-job calendar; synced into blocks. */
  ical_url: string | null;
  ical_synced_at: string | null;
  active: boolean;
  /** Per-weekday hours keyed "0".."6": null/absent = business hours, false = day off, [open, close] minutes. */
  hours: EmployeeHours | null;
  /** Public website draws slots from workers with this on (none on = whole-business calendar). */
  takes_web_bookings: boolean;
  phone: string | null;
  /** 1–6 → --color-worker-N (calendar lane stripe, avatar ring). */
  color: number;
  /** Weekdays (0=Sun..6=Sat) they'd rather not work — a hint on the calendar and when assigning, never a block. */
  prefers_off: number[];
}

export type EmployeeHours = Record<string, false | [number, number] | null>;

export interface Service {
  id: string;
  kind: "detail" | "addon";
  name: string;
  note: string | null;
  active: boolean;
  sort: number;
  /** The steps this service includes — seeds each job's checklist. */
  checklist: string[];
}

export interface ServicePricing {
  service_id: string;
  size_id: string; // SizeId or '*'
  price: number;
  minutes: number;
}

export interface PlanPricing {
  cadence: PlanCadence;
  size_id: SizeId;
  price: number;
}

export interface WeeklyHours {
  weekday: number;
  enabled: boolean;
  open_min: number;
  close_min: number;
}

export interface Block {
  id: string;
  date: string;
  start_min: number;
  end_min: number;
  reason: string | null;
  /** null = business-wide block; set = that employee's time off. */
  employee_id: string | null;
  source: "manual" | "ical";
  ical_uid: string | null;
}

export interface Plan {
  id: string;
  created_at: string;
  customer_id: string;
  vehicle_id: string | null;
  cadence: PlanCadence;
  interval_days: number | null;
  per_visit_price: number;
  preferred_dow: number | null;
  preferred_min: number | null;
  duration_min: number;
  address: string | null;
  status: PlanStatus;
  starts_on: string;
  ends_on: string | null;
  billing_note: string | null;
  notes: string | null;
  email_confirmations: boolean;
  /** True = no discounted entry detail — the plan starts straight at the maintenance rate. */
  skip_entry: boolean;
  /** Who does this plan's visits; generated visits are assigned to them. null = the owner. */
  employee_id: string | null;
}

export interface Appointment {
  id: string;
  created_at: string;
  legacy_id: number | null;
  customer_id: string | null;
  vehicle_id: string | null;
  plan_id: string | null;
  source: AppointmentSource;
  status: AppointmentStatus;
  date: string;
  start_min: number;
  duration_min: number;
  size_id: string | null;
  size_label: string | null;
  service_name: string;
  addons: Addon[];
  price: number;
  address: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  notes: string | null;
  started_at: string | null;
  completed_at: string | null;
  completion_note: string | null;
  gcal_event_id: string | null;
  /** Keep-all-the-money flag: no employee split on this job's payments. */
  self_done: boolean;
  /** Who did the detail; null = the owner (or unassigned pre-0015 history). */
  employee_id: string | null;
  /** What's included, ticked on site (seeded from services.checklist + add-ons). */
  checklist: ChecklistItem[];
  cancelled_at: string | null;
  /** utm/gclid/referrer the website stamped on a web booking (0022). */
  attribution: Record<string, string> | null;
}

export interface LedgerEntry {
  id: string;
  created_at: string;
  customer_id: string;
  appointment_id: string | null;
  plan_id: string | null;
  kind: EntryKind;
  amount: number;
  method: PaymentMethod | null;
  occurred_on: string;
  memo: string | null;
  collected_by: "owner" | "washer";
  settled_on: string | null;
  /** What the processor kept (Stripe). Splits run on amount - processor_fee. */
  processor_fee: number;
  /** Explicit payee for a payment with no appointment (balance/prepay). null = resolve via plan, else nobody. */
  employee_id: string | null;
  /** Tip on a payment — the worker's, outside the split and the customer balance. */
  tip: number;
}

export type AppointmentEventKind =
  | "booked" | "started" | "completed" | "cancelled" | "no_show" | "reopened"
  | "rescheduled" | "assigned" | "price_changed" | "vehicles_changed" | "edited";

/** A signed crew note on a client and/or one job (0042). appointment_id null = about the client. */
export interface CustomerNote {
  id: string;
  created_at: string;
  customer_id: string | null;
  appointment_id: string | null;
  author_user_id: string;
  author_name: string;
  body: string;
}

/** One line of a job's timeline, written by the appointments_timeline trigger (0030). */
export interface AppointmentEvent {
  id: number;
  appointment_id: string;
  at: string;
  actor_user_id: string | null;
  kind: AppointmentEventKind;
  detail: Record<string, unknown>;
}

export interface AppointmentPhoto {
  id: string;
  appointment_id: string;
  /** Storage object path in the private job-photos bucket. */
  path: string;
  kind: "before" | "after";
  taken_by: string | null;
  created_at: string;
}

export interface ChecklistItem {
  id: string;
  name: string;
  done: boolean;
}

export type PaymentRequestKind = "job" | "balance" | "prepay";
export type PaymentRequestStatus = "pending" | "paid" | "canceled" | "expired";

export interface PaymentRequest {
  id: string;
  created_at: string;
  customer_id: string;
  appointment_id: string | null;
  plan_id: string | null;
  kind: PaymentRequestKind;
  amount: number;
  visits: number | null;
  discount: number;
  memo: string | null;
  stripe_session_id: string | null;
  url: string | null;
  status: PaymentRequestStatus;
  paid_at: string | null;
  processor_fee: number | null;
  ledger_entry_id: string | null;
}

export interface Reminder {
  id: string;
  created_at: string;
  due_on: string;
  title: string;
  body: string | null;
  customer_id: string | null;
  vehicle_ids: string[];
  sent_at: string | null;
  done_at: string | null;
}

export interface Expense {
  id: string;
  occurred_on: string;
  category: string;
  amount: number;
  memo: string | null;
  recurring_id: string | null;
  /** Ad spend: the marketing campaign this expense paid for. */
  campaign_id: string | null;
  /** 'google_ads' = written by the sync (one row per Google campaign per month). */
  source: string | null;
  google_campaign_id: string | null;
  /** A worker fronted this out of pocket; it comes off their Payouts balance until reimbursed_on (settled). */
  paid_by_employee_id: string | null;
  reimbursed_on: string | null;
  created_at: string;
}

// ── Marketing (0024) ─────────────────────────────────────────────────────────

export type ChannelId =
  | "google_ads"
  | "google_lsa"
  | "google_organic"
  | "meta_ads"
  | "social"
  | "nextdoor"
  | "print"
  | "partnership"
  | "referral"
  | "word_of_mouth"
  | "other";
export type CampaignStatus = "planned" | "active" | "paused" | "ended";
export type LeadKind = "call" | "text" | "form" | "email_signup" | "boat_inquiry" | "dm" | "in_person";
export type LeadStatus = "new" | "contacted" | "quoted" | "booked" | "lost";
export type TaskPhase = "now" | "month" | "season" | "ongoing";

export interface MarketingCampaign {
  id: string;
  created_at: string;
  channel: ChannelId;
  name: string;
  status: CampaignStatus;
  start_on: string | null;
  end_on: string | null;
  monthly_budget: number | null;
  target_cpa: number | null;
  utm_campaign: string | null;
  notes: string | null;
  /** The Google Ads campaign this CRM campaign mirrors (synced spend lands here). */
  google_campaign_id: string | null;
}

/** Mirror of a Google Ads campaign, refreshed by the nightly sync (0031). */
export interface AdCampaign {
  google_id: string;
  name: string;
  status: "ENABLED" | "PAUSED" | string;
  channel: string;
  daily_budget: number | null;
  budget_resource: string | null;
  synced_at: string;
}

export interface AdMetric {
  google_id: string;
  date: string;
  cost: number;
  clicks: number;
  impressions: number;
  conversions: number;
  conv_value: number;
  phone_calls: number;
}

export interface Lead {
  id: string;
  created_at: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  kind: LeadKind;
  channel: ChannelId | null;
  campaign_id: string | null;
  status: LeadStatus;
  lost_reason: string | null;
  est_value: number | null;
  contacted_at: string | null;
  /** next touch (ymd); set on a first reply or quote, cleared when the lead closes */
  follow_up_on: string | null;
  customer_id: string | null;
  email_signup_id: string | null;
  attribution: unknown;
  notes: string | null;
}

export interface MarketingTask {
  id: string;
  created_at: string;
  phase: TaskPhase;
  sort: number;
  title: string;
  detail: string | null;
  channel: ChannelId | null;
  due_on: string | null;
  done_on: string | null;
}

// ── Client texts (0025): synced from Tyler's Mac, summarized nightly by Claude ─────

export interface CustomerMessage {
  id: string;
  sent_at: string;
  from_me: boolean;
  body: string | null;
  has_attachment: boolean;
  /** Whose thread this text is from: one of the client's other contacts, or null = the client. */
  contact_id?: string | null;
}

/** Someone else who speaks for a client (0043): a spouse, an assistant, a property manager. */
export interface CustomerContact {
  id: string;
  customer_id: string;
  name: string;
  relation: string | null;
  phone: string | null;
  notes: string | null;
}

export interface CustomerInsight {
  customer_id: string;
  updated_at: string;
  through_message_at: string | null;
  message_count: number;
  summary: string | null;
  facts: { label: string; value: string }[];
  open_items: { text: string; since: string }[];
  sentiment: "happy" | "neutral" | "at_risk" | null;
  next_step: string | null;
  /** drafted next text (0027); hidden by src/lib/suggestions.ts once it no longer fits */
  suggestion_goal: "reply" | "rebook" | "review" | "check_in" | "call" | "referral" | "offer" | "none" | null;
  suggestion_text: string | null;
  suggestion_why: string | null;
  suggest_on: string | null;
  suggestion_done_at: string | null;
}

/** One client-texts run on Tyler's Mac (0026): nightly, button, or manual. */
export interface TextSyncRun {
  id: string;
  requested_at: string;
  source: "button" | "nightly" | "manual";
  status: "pending" | "running" | "done" | "error";
  started_at: string | null;
  finished_at: string | null;
  texts_synced: number | null;
  cards_updated: number | null;
  error: string | null;
  /** Set = a "Handle an issue" request for this client (0040); null = a plain sync. */
  customer_id: string | null;
  /** Tyler's note on what's going on. */
  ask: string | null;
  result: HelpResult | null;
}

/** What the Mac drafted for a "Handle an issue" request (scripts/client-texts/help.mjs). */
export interface HelpResult {
  text: string;
  /** On us (we moved/cancelled, ran late, missed something) → credit = settings.make_good_credit. */
  our_fault: boolean;
  credit: number;
  notes: string[];
  credit_applied_at?: string;
}

export type CompanyLedgerKind = "revenue" | "payout" | "capital" | "expense";
/** 'gabe' is pre-0015 history; new employee payouts are 'employee' + employee_id. */
export type PayoutParty = "gabe" | "ceo" | "employee";

export interface CompanyLedgerEntry {
  id: string;
  occurred_on: string;
  kind: CompanyLedgerKind;
  party: PayoutParty | null;
  employee_id: string | null;
  amount: number; // revenue/capital > 0, payout/expense < 0
  memo: string | null;
  ledger_entry_id: string | null;
  expense_id: string | null;
  collected_by: "owner" | "washer" | null;
  settled_on: string | null;
  created_at: string;
}

export interface RecurringExpense {
  id: string;
  name: string;
  category: string;
  expected_amount: number;
  cadence: "monthly" | "yearly";
  due_day: number;
  due_month: number | null;
  active: boolean;
  created_at: string;
}

export const SIZES: { id: SizeId; label: string }[] = [
  { id: "sedan", label: "Car / Sedan / Coupe" },
  { id: "midsize", label: "Midsize SUV / Truck" },
  { id: "large", label: "Large SUV / Truck" },
];

export const sizeLabel = (id: string | null | undefined) =>
  SIZES.find((s) => s.id === id)?.label ?? id ?? "";

/** "2021 Tesla Model 3" / "24′ Boston Whaler", falling back to size when blank. */
export const vehicleLabel = (v: Pick<Vehicle, "year" | "make" | "model" | "size_id"> & Partial<Pick<Vehicle, "kind" | "length_ft">>) => {
  const name = [v.year, v.make, v.model].filter(Boolean).join(" ");
  if (v.kind === "boat") return [v.length_ft ? `${v.length_ft}′` : null, name || "Boat"].filter(Boolean).join(" ");
  return name || sizeLabel(v.size_id);
};

export const EXPENSE_CATEGORIES = ["supplies", "fuel", "equipment", "insurance", "marketing", "other"];
export const PAYMENT_METHODS: PaymentMethod[] = ["cash", "zelle", "venmo", "card", "check", "other"];
