-- The feed a user lands on: a saved Discover query string (province=ON&discipline=swe&term=S2027),
-- set in onboarding or with "Make this my default". Parsed and validated by parseFeedParams in the app.
alter table public.profiles
  add column feed_defaults text check (feed_defaults is null or (length(feed_defaults) <= 500 and feed_defaults !~ '[\s<>"]'));
