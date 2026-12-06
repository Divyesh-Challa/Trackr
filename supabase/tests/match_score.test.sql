-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

select is((public.split_posting(E'**Minimum Qualifications:**\n- Python and SQL\n\n**Preferred Qualifications:**\n- Docker\n- Kubernetes\n\n### About us\nWe use Go.')).preferred,
  E'- Docker\n- Kubernetes\n', 'lines under a preferred heading are nice-to-haves until the next heading');
select is((public.split_posting(E'## Requirements\n- Python and C++; experience with Rust is a plus\n- AWS is an asset')).preferred,
  E' experience with Rust is a plus\n- AWS is an asset\n', 'only the clause that calls itself a plus or an asset is a nice-to-have');
select is((public.split_posting(E'### Ways to stand out from the crowd:\n- CUDA\n- Triton\nAt Acme we build GPUs.')).required,
  E'At Acme we build GPUs.\n', 'a nice-to-have section ends when its list does');
select is((public.split_posting(null)).preferred, '', 'no description, no nice-to-haves');

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000d1', 'm1@test.local'),
  ('00000000-0000-0000-0000-0000000000d2', 'm2@test.local');
insert into public.jobs (source, source_id, company_name, title, job_url, job_url_canonical, description_md)
values ('greenhouse', 'm-1', 'Match Co', 'Backend Intern', 'https://x.test/m-1', 'test:m-1',
        E'**Requirements**\n- Python and PostgreSQL\n\n**Nice to have**\n- Docker\n- Python again');
select is((select skills_preferred from public.jobs where job_url_canonical = 'test:m-1'), array['Docker'],
  'a skill named in both sections stays required');

insert into public.resume_bullets (user_id, section, heading, content)
values ('00000000-0000-0000-0000-0000000000d1', 'skills', 'Languages', 'Python, Docker');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);
-- Required: Python, PostgreSQL (weight 2 each); preferred: Docker (weight 1). Have Python + Docker: (2 + 1) / 5 = 60.
select is((select match_percent from public.job_feed where job_url_canonical = 'test:m-1'), 60, 'required skills weigh twice as much as nice-to-haves');
select is((select match_have from public.job_feed where job_url_canonical = 'test:m-1'), array['Docker', 'Python'], 'the feed lists the skills my resume shows');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d2","role":"authenticated"}', true);
select is((select match_have from public.job_feed where job_url_canonical = 'test:m-1'), null, 'another user sees nothing from my resume');

select * from finish();
rollback;
