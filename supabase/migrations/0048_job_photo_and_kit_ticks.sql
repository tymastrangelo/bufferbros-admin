-- Two more ticks on every job (Tyler, 2026-12-01): shoot website-grade photos, and leave the kit.
-- The website overhaul needs wide whole-car shots and true before/afters; the kit line makes the
-- leave-behind a step instead of a habit. Same mechanism as 0044: EVERY_JOB in src/lib/checklist.ts
-- seeds dashboard bookings, the column default covers website bookings, and the update adds the
-- ticks to jobs already on the calendar. Keep the wording in step with checklist.ts.
alter table appointments alter column checklist set default
  '[{"id":"always:photos","name":"Website photos: phone sideways, whole car in frame, a before and an after from the same spot, no plate showing","done":false},{"id":"always:story","name":"Post a story: video or photo with music, suds on the car","done":false},{"id":"always:album","name":"Add photos to our photo album","done":false},{"id":"always:kit","name":"Leave the kit in the car: towel wrap, cards, review card, mints","done":false}]'::jsonb;

update appointments
set checklist = checklist ||
  '[{"id":"always:photos","name":"Website photos: phone sideways, whole car in frame, a before and an after from the same spot, no plate showing","done":false},{"id":"always:kit","name":"Leave the kit in the car: towel wrap, cards, review card, mints","done":false}]'::jsonb
where status in ('pending', 'scheduled')
  and not checklist @> '[{"id":"always:photos"}]'::jsonb;
