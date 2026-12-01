-- Current push: something Tyler is promoting right now (a referral ask, a seasonal offer), written
-- in Settings and read by every follow-up draft (scripts/client-texts/summarize.mjs).
--   settings.push_brief    his words: the offer, who it's for, the exact terms
--   settings.push_ends_on  last day it runs; blank or past = off
--   settings.push_set_at   stamped by saveSettings so each client is re-read once per push
-- Two new draft goals carry it: "referral" (ask a happy client to send a friend) and "offer".
-- Referral credit goes from $10 to $20 each (Tyler, 2026-12-01).

alter table public.customer_insights drop constraint if exists customer_insights_suggestion_goal_check;
alter table public.customer_insights
  add constraint customer_insights_suggestion_goal_check
  check (suggestion_goal in ('reply', 'rebook', 'review', 'check_in', 'call', 'referral', 'offer', 'none'));

insert into settings (key, value) values ('referral_credit', '20')
  on conflict (key) do update set value = excluded.value;

-- Seeded as a draft and left off (no end date) until Tyler confirms the terms in Settings.
insert into settings (key, value) values
  ('push_brief', E'Two things for the holidays, both through Dec 31.\n1) New Year plan: start a maintenance plan (weekly, every other week or monthly) and your first detail is 20% off when it''s booked by Dec 31. Plan visits start in January. For past customers who aren''t on a plan, and people who asked about pricing.\n2) Referral: give $20, get $20. Send a friend or neighbor: they get $20 off their first detail, and you get $20 off your next one once theirs is done. They just mention your name when they book. For happy customers, especially ones already on a plan.'),
  ('push_ends_on', '')
  on conflict (key) do nothing;
