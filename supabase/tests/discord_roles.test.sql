-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

update public.discord_post_state set next_post_at = '-infinity';
update public.jobs set discord_posted_at = now() where discord_posted_at is null;

insert into public.jobs (source, source_id, company_name, title, city, province, term, job_url, job_url_canonical, first_seen_at)
select 't', 'd' || n, 'Acme', 'Software Intern ' || n, 'Waterloo', 'ON', 'W2027',
       'https://acme.example/' || n, 'acme.example/' || n, now() - make_interval(mins => 30 - n)
from generate_series(1, 12) n;
insert into public.jobs (source, source_id, company_name, title, job_url, job_url_canonical, first_seen_at)
values ('t', 'old', 'Acme', 'Old Intern', 'https://acme.example/old', 'acme.example/old', now() - interval '3 hours');
insert into public.jobs (source, source_id, company_name, title, job_url, job_url_canonical, is_active)
values ('t', 'closed', 'Acme', 'Closed Intern', 'https://acme.example/closed', 'acme.example/closed', false);

create temp table batch1 as select * from public.ingest_claim_discord(10, 300);
select is((select count(*) from batch1), 10::bigint, 'a batch is at most 10 roles');
select is((select min(title) from batch1 where title = 'Software Intern 1'), 'Software Intern 1', 'the oldest new role goes first');
select is((select count(*) from batch1 where title in ('Old Intern', 'Closed Intern')), 0::bigint,
  'roles first seen over 2 hours ago and closed roles are never posted');
select is_empty($$ select * from public.ingest_claim_discord(10, 300) $$, 'a second claim inside 5 minutes gets nothing');

update public.discord_post_state set next_post_at = now() - interval '1 second';
select results_eq(
  $$ select title from public.ingest_claim_discord(10, 300) order by title $$,
  $$ values ('Software Intern 11'), ('Software Intern 12') $$,
  'after the interval the next batch holds only the roles not posted yet');

update public.discord_post_state set next_post_at = '-infinity';
select is_empty($$ select * from public.ingest_claim_discord(10, 300) $$, 'nothing new claims nothing');
select ok((select next_post_at = '-infinity' from public.discord_post_state),
  'an empty claim does not use up the 5-minute window');

select public.ingest_defer_discord((select array_agg(job_id) from batch1 where title in ('Software Intern 1', 'Software Intern 2')), 120);
select ok((select next_post_at > now() + interval '110 seconds' from public.discord_post_state),
  'a deferral holds the next batch for the retry-after wait');
update public.discord_post_state set next_post_at = '-infinity';
select results_eq(
  $$ select title from public.ingest_claim_discord(10, 300) order by title $$,
  $$ values ('Software Intern 1'), ('Software Intern 2') $$,
  'deferred roles are claimed again by the next batch');
select throws_ok(
  $$ set local role authenticated; select * from public.ingest_claim_discord() $$, '42501',
  null, 'signed-in users cannot claim roles');

select * from finish();
rollback;
