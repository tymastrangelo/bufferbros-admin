-- The website shows the real Google rating and real reviews, from one place.
--   settings.google_rating / google_review_count  what the profile shows (the site read "5.0" by hand; it was 4.9 of 17)
--   google_reviews                                the reviews themselves, for the website's reviews wall
-- Seeded 2026-12-01 from the profile as Tyler pasted it. Google only gives relative dates
-- ("a month ago"), so posted_on is approximate. A daily sync from the Google Places API keeps both
-- current once a key exists; until then these are updated by hand.
-- Staff can read; the website reads with the service role. Not customer data, so not in LARP.

create table if not exists google_reviews (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  source_id   text unique,            -- Google's id once the API sync runs; null for the seeded rows
  author      text not null,
  rating      int  not null check (rating between 1 and 5),
  body        text,                   -- null = stars only
  posted_on   date,
  owner_reply text,
  shown       boolean not null default true  -- false keeps it off the website (e.g. our own review)
);
alter table google_reviews enable row level security;
create policy staff_read on google_reviews for select to authenticated using ((select is_staff()));
create policy owners_all on google_reviews for all to authenticated using ((select is_owner())) with check ((select is_owner()));

insert into settings (key, value) values ('google_rating', '4.9'), ('google_review_count', '17')
  on conflict (key) do update set value = excluded.value;

insert into google_reviews (author, rating, body, posted_on, owner_reply, shown) values
  ('Tyler Mastrangelo', 5, 'These guys are the best. Got my 4Runner looking like it just came from the showroom. Would highly recommend, no matter the level of clean your car is. They also offer amazing maintenance plans that keep my 4Runner looking great all year.', '2026-11-01', null, false),
  ('Steve Marchi', 5, 'Unreal attention to detail from Gabe! We tasked him with an extremely dirty truck, filled with a years worth of dog hair, sand, and crumbs from a 2 year old. Extremely friendly and great customer service. I’ve already recommended him to family and friends', '2026-11-01', null, true),
  ('Jen Alsokary', 5, 'My car looked brand new when they were done with it! I was so excited with my “new” car, I was hesitant to drive it and mess it up with puddles and rain! The interior was spotless as well. Living near the beach and tracking sand in and out, I’m amazed how perfectly clean they were able to get it! Highly recommend and will definitely use again!', '2026-09-01', 'Thanks so much for the kind words, Jen!', true),
  ('Mike Held', 5, 'I first heard of Buffer Bros Mobile Detailing through social media and all the great comments they received. I decided to try them out to see if they were as good as they were purportedly suppose to be. Here is my review of them. I was more than impressed by the on time arrival as they booked my wife and my car''s for 8:00 a.m. at our home and our detailer Gabe arrived actually a few minutes before. Gabe was ready to work and had all his supplies at hand. All I needed to provide him with was a water spigot and an electrical outlet. Fast forward to 4:45pm and Gabe was finished. Both my wife and I were blown away on what an excellent job Gabe did on both our cars. My car pictured above a 2018 GMC Terrain of which I sheepishly admit I never had detailed, looked again, like a brand new car I bought. Pictured is Gabe the hard working detailer next to my shiny "new" car. The back seat pictured and carpets were immaculate something that really surprised me as we had two young grandchildren who turned it into a mini science lab with drinks spilled (note: sippy cups are not fool proof) and other unidentified substances did not succumb to my cleaning efforts - until Gabe arrived on the scene. In short, if you are looking for a good detailing job then look no further than Buffer Bros.', '2025-12-01', 'Thank you so much for the kind words! We’re so glad Gabe could bring both cars back to life - we appreciate your support and look forward to the next visit!', true),
  ('Lisa Sachs', 5, 'Awesome experience!  There is nothing better than getting into a spotless car both inside and out!  Buffer Bros does it right, down to the tiniest detail.', '2026-08-01', 'Appreciate this so much! Nothing beats getting into a clean car, and we love hearing it. Thanks for trusting us with yours, see you next time!', true),
  ('elizabeth savage', 4, 'Gabe is very polite and respectful. The big, dirty car was done very well.', '2026-11-10', null, true),
  ('Janet Cunningham', 5, 'Absolutely the best came at 8:00 am Sat morning.  Finished on time and both cars were well cleaned and waxed.  I would definitely recommend them', '2026-11-01', 'Thanks so much, Janet! We’re glad you enjoyed the detail and that everything was finished right on time. We truly appreciate your recommendation and look forward to keeping things shining for you!', true),
  ('Philip Lesher', 5, 'Gabe from buffer Bros did a fantastic job on the car. Today, I have a traverse. It took quite a while, and the price was reasonable. Great work. Come right to the house on time. Even left the mint on the console', '2025-12-01', null, true),
  ('Jim Heglund', 5, 'Tyler and Gabe did a fantastic job on my old Jeep. It looked like new when they were done. They are honest and dependable. They really pay attention to detail and I highly recommend them!', '2025-12-01', 'Thank you so much for the kind words! We’re glad you loved the result — it was a pleasure working on your Jeep!', true),
  ('Scott', 5, 'Tyler and Gabe did a great job detailing my 2003 Jag. Looks new again. They were prompt and professional. I highly recommend Buffer Bros and will use them again.', '2025-12-01', 'Thank you so much for your kind words Scott! We appreciate your business and are excited to take care of your cars again!', true),
  ('Phran Geasling', 5, 'Was looking for a mobile detail company when I found a new start-up close by on Marco Island. I was able to book quickly and Dave arrived promptly, was polite and did a great job on making my 10 year old vehicle look new again! I was very pleased with the result and will keep them in mind for future “ refreshers”!', '2025-12-01', 'Thank you so much Phran! We are thrilled to hear that you had such a great experience with Buffer Bros, giving your 10 year old ride a full interior and exterior refresh.', true),
  ('Christopher Hennessy', 5, 'Exceptional Service, provide meticulous cleaning and detailing.', '2026-11-01', null, true),
  ('ML Meade', 5, 'I am thankful to Buffer Bros for doing such fine work in detailing my car inside and out. It looks better than ever! Thank you!', '2025-12-01', 'Thank you for your kind words! We’re thrilled to hear your car looks better than ever—keeping it pristine is what we love to do!', true),
  ('Erin Powers', 5, 'Anthony and Ronnie are the best!! Such an incredible job & I’ll never go anywhere else. I highly recommend', '2025-12-01', null, true),
  ('Brian Bockholdt', 5, 'Car looked amazing. Excellent attention to detail.', '2025-12-01', 'Thank you for your kind words! We take pride in our attention to detail and are thrilled to hear your car looked amazing.', true),
  ('Gabriel Tschida', 5, 'Wow these guys are amazing', '2025-12-01', null, true),
  ('Alan LaCava', 5, null, '2026-11-17', null, true),
  ('John Halle', 5, null, '2026-11-17', null, true);
