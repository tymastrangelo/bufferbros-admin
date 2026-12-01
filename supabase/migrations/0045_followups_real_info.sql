-- Follow-ups read the real record.
-- 1. customers.updated_at: the drafted follow-ups (scripts/client-texts/summarize.mjs) only
--    re-read a client on new texts or a booking, so editing their notes, status or review flags
--    left a stale draft up. Any edit to the row now stamps it and the next run re-drafts.
-- 2. A review ask needs a finished detail. The 10/20 batch queued "Ask X for a Google review"
--    for imported contacts who never had one (Tom Eiseman was only ever quoted); close those,
--    and any review-ask reminder queued for a client with no completed detail is born done.

alter table customers add column if not exists updated_at timestamptz not null default now();

create or replace function customers_touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;
create or replace trigger customers_touch_updated_at before update on customers
  for each row execute function customers_touch_updated_at();

create or replace function reminders_skip_reviewed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from customers where id = new.customer_id and review_left_on is not null)
     or not exists (select 1 from appointments where customer_id = new.customer_id and status = 'completed') then
    new.done_at := now();
  end if;
  return new;
end $$;

update reminders r set done_at = now()
  where r.done_at is null and r.body like '%g.page/r/%' and r.customer_id is not null
    and not exists (select 1 from appointments a where a.customer_id = r.customer_id and a.status = 'completed');
