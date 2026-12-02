-- Offers: seasonal promotions run from Marketing → Offers (Tyler, 2026-12-02: "a place in my admin
-- dash that i can toggle these sort of holiday offers and create them and be able to edit everything
-- that shows on the website about them"). Replaces the website's hard-coded lib/season.js and the
-- Settings "Current push" once their readers move over.
--
-- LIVE = active and today (America/New_York) is within starts_on (null = already started) ..
-- ends_on, both inclusive. At most one offer is live: the dashboard refuses to save or turn on an
-- active offer whose dates overlap another active one (src/lib/offers.ts › overlappingOffer), and
-- live_offer() still returns a single row, picked deterministically, if two ever slip through.
-- Text fields may carry two tokens, replaced wherever they're shown:
--   {pct}   the offer's plan_discount_pct, or the base settings.plan_initial_discount_pct when null
--   {ends}  ends_on as "Dec 31"
-- While live, plan_discount_pct (when set) REPLACES the base first-plan-detail discount:
-- effective_plan_discount_pct() here, getCatalog() in the dashboard (src/lib/queries.ts).
--
-- Deliberately NOT changed: settings.plan_initial_discount_pct keeps its hand-set value, and the
-- settings push_brief / push_ends_on / push_set_at rows stay. The live website and the follow-up
-- drafter (scripts/client-texts) still read those until their code switches to this table. After
-- that, set the base discount back to 10 and retire the push_* settings.
-- Marketing data is always real: this table stays out of LARP's FAKE_TABLES.

create table if not exists offers (
  id                uuid primary key default gen_random_uuid(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  name              text not null,                          -- internal, e.g. "Holiday 2026"
  active            boolean not null default false,         -- the on/off switch
  starts_on         date,                                   -- null = starts as soon as it's on
  ends_on           date not null,                          -- inclusive, New York time
  headline          text not null,
  strip_text        text,                                   -- after the headline in the strip (desktop)
  strip_text_short  text,                                   -- the one line phones show
  link_href         text not null default '/packages#plans' check (link_href like '/%'),
  plans_note        text,                                   -- the line in the plans sections
  popup_on          boolean not null default true,
  popup_body        text,
  popup_button      text,
  plan_discount_pct numeric check (plan_discount_pct between 0 and 100), -- null = keep the base
  snow              boolean not null default false,
  pauses_welcome    boolean not null default true,          -- pauses the 5% WELCOME5 popup while live
  push_brief        text,                                   -- what the follow-up drafter may promote
  check (starts_on is null or starts_on <= ends_on)
);

create or replace function offers_touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;
create or replace trigger offers_touch_updated_at before update on offers
  for each row execute function offers_touch_updated_at();

-- Staff read, owner writes (same as settings and the catalog). The website uses the service role.
alter table offers enable row level security;
create policy staff_read on offers for select to authenticated using ((select is_staff()));
create policy owners_all on offers for all to authenticated using ((select is_owner())) with check ((select is_owner()));

alter publication supabase_realtime add table offers;

-- The one live offer, or no row. Security invoker: staff see it through RLS, the service role always.
create or replace function live_offer() returns setof offers
language sql stable set search_path = public as $$
  select * from offers
  where active
    and (starts_on is null or starts_on <= (now() at time zone 'America/New_York')::date)
    and ends_on >= (now() at time zone 'America/New_York')::date
  order by starts_on desc nulls last, updated_at desc
  limit 1
$$;

-- What a plan's first detail is discounted right now: the live offer's, else the base setting.
create or replace function effective_plan_discount_pct() returns numeric
language sql stable set search_path = public as $$
  select coalesce(
    (select plan_discount_pct from live_offer()),
    (select nullif(value, '')::numeric from settings where key = 'plan_initial_discount_pct'),
    10
  )
$$;

revoke execute on function live_offer(), effective_plan_discount_pct() from public, anon;
grant execute on function live_offer(), effective_plan_discount_pct() to authenticated, service_role;

-- The running holiday offer, so nothing changes on day one. Its push brief is copied from Settings.
insert into offers (
  name, active, starts_on, ends_on, headline, strip_text, strip_text_short, link_href, plans_note,
  popup_on, popup_body, popup_button, plan_discount_pct, snow, pauses_welcome, push_brief
)
select
  'Holiday 2026', true, null, '2026-12-31',
  'Ring in the new year with a clean car',
  'Start a plan by {ends} and your first detail is {pct}% off.',
  '{pct}% off your first detail with a plan. Ends {ends}.',
  '/packages#plans',
  'Start a plan by {ends} and the first detail is {pct}% off.',
  true,
  'Start a maintenance plan by {ends} and your first detail is {pct}% off. Weekly, every two weeks or monthly, with plan visits starting in January.',
  'Book my first detail',
  20, true, true,
  (select value from settings where key = 'push_brief')
where not exists (select 1 from offers where name = 'Holiday 2026');
