# Trackr

> Canadian tech internships and co-ops in one feed, and a tracker for every application.
> **Live:** [trackrjobs.ca](https://trackrjobs.ca)

[![CI](https://github.com/Divyesh-Challa/Trackr/actions/workflows/ci.yml/badge.svg)](https://github.com/Divyesh-Challa/Trackr/actions/workflows/ci.yml)
[![Next.js 15](https://img.shields.io/badge/Next.js-15-black?logo=next.js)](https://nextjs.org/)
[![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%2B%20Auth-3ECF8E?logo=supabase)](https://supabase.com/)

## Why

Applying to dozens of co-ops a term means juggling a spreadsheet, stale job lists and
missed follow-ups. Trackr pulls open Canadian roles from company job boards every hour,
and lets you track each application from wishlist to offer.

## Features

- **Jobs feed** (`/discover`): internships and co-ops across Canada, from public company
  job boards (Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Recruitee) and community
  lists. It includes the startups and mid-size companies big job sites miss. You can
  search and filter by term, province, remote, field and company size. Pay is shown only
  when the posting states it. Roles drop off when they close or their term starts.
- **Tracker** (`/board`):
  - Drag-and-drop board (mouse, touch and keyboard), plus list and insights views.
  - Deadlines and follow-up reminders, tasks, contacts and notes.
  - Add an application by pasting a posting link.
  - CSV import and export.
- **Pro** ($7.99 CAD/month, $29 CAD per 4-month term, or $80 CAD/year): unlimited applications, plus AI tools on Google Gemini.
  The tools tailor your resume, draft a cover letter, and run interview practice with STAR
  feedback. They only rewrite and select from your own bullets. Every line cites its
  source, and invented numbers are caught on the server.
- **Your data:** row-level security on every table, data export, account deletion, and a
  PIPEDA-oriented [privacy policy](https://trackrjobs.ca/privacy).

## Stack

| Layer | Tech |
|---|---|
| App | Next.js 15 (App Router), React 19, Tailwind, TanStack Query, dnd-kit, framer-motion + GSAP |
| Data & auth | Supabase (Postgres, RLS, Auth); migrations in `supabase/migrations`, pgTAP tests in `supabase/tests` |
| Jobs pipeline | TypeScript on Supabase Edge Functions (`supabase/functions`), called by pg_cron: new postings every 5 minutes, Workday every 30 seconds, and the hourly full pass in steps that each fit one call. A weekly Python job (`ingest/`) discovers new company boards |
| Billing & AI | Stripe Checkout + customer portal; Google Gemini on a billed key for the AI tools (the Anthropic API, Claude Sonnet 5.5, is also supported), with quotas in Postgres |
| Ops | Cloudflare Workers via OpenNext, deployed from main by Workers Builds; Sentry, nightly encrypted `pg_dump` backups, CI with Playwright end-to-end tests |

## Run it locally

Prerequisites: Node 20+, [Deno](https://deno.com/) 2, Python 3.12, Docker, and the [Supabase CLI](https://supabase.com/docs/guides/local-development).

```bash
make db-start        # local Postgres + Auth; applies migrations, prints keys
make db-test         # database tests (RLS isolation, ingestion, billing, AI quotas)

cp frontend/.env.example frontend/.env.local   # set the publishable key printed above
cd frontend && npm install && npm run dev      # http://localhost:3000

make ingest          # fill the local feed from live sources (about 6 min)
```

Sign in with Google, GitHub, or a 6-digit emailed code. Local emails go to Mailpit at http://127.0.0.1:54324; the code is in the message. After changing `supabase/templates`, run `supabase stop && make db-start`; hosted projects get the same templates from `node scripts/set-auth-email-templates.mjs <project-ref>`.

Other checks: `npm run typecheck`, `npm run lint`, `npm test`, `npm run e2e` (in `frontend/`), and `make ingest-test` (board discovery).

### Where jobs come from

- **Community lists:** [SimplifyJobs/Summer2027-Internships](https://github.com/SimplifyJobs/Summer2027-Internships) (including off-season terms), [negarprh/Canadian-Tech-Internships-2027](https://github.com/negarprh/Canadian-Tech-Internships-2027) and [Bobwillrule/Canadian-Internship-List](https://github.com/Bobwillrule/Canadian-Internship-List).
- **Company job boards:** every apply link in those lists reveals a board, which is then scanned whole. More boards come from `ingest/boards.yaml`, which `make discover` builds from `ingest/seeds.yaml` and YC companies in Canada. A weekly workflow opens a PR when it finds new boards.

### Optional services

- **Stripe:** put `STRIPE_SECRET_KEY` in `frontend/.env.local` and run `node frontend/scripts/stripe-setup.mjs`. It creates the product, prices, portal and webhook.
- **AI:** the live app runs Gemini. Set `AI_PROVIDER=gemini` and `GEMINI_API_KEY` (optionally `GEMINI_MODEL`, default `gemini-3.6-flash`), and use a billed Google AI key: Gemini's free tier may train on prompts, which the privacy policy rules out. Leave `AI_FREE_TIER` unset in production. Without `AI_PROVIDER=gemini`, the app uses the Anthropic API when `ANTHROPIC_API_KEY` is set. `AI_DAILY_BUDGET_USD` caps total daily spend (default $5).
- **Discord:** set the Edge Function secret `DISCORD_WEBHOOK_URL` and the ingest lanes post newly found open roles to that channel, in one message of up to 10 roles at most every 5 minutes, each linking to its Trackr page with `utm_source=discord`. On HTTP 429 the roles wait for the next batch after Discord's retry-after. Set the site environment variable `DISCORD_INVITE_URL` to show a Join the Discord link in the landing footer and on Home. Both stay off when unset.
- **Sentry:** set `NEXT_PUBLIC_SENTRY_DSN`.

Each one stays off, with a clear message in the UI, until its key is set.

## Deploys

trackrjobs.ca is the `trackr-frontend` Cloudflare Worker. Every push to `main` builds and deploys it through Cloudflare Workers Builds, set up in the Worker's **Settings > Builds** in the Cloudflare dashboard: root directory `frontend`, a build command that stops unless both Supabase build variables are set and then runs `npx opennextjs-cloudflare build`, deploy command `npx opennextjs-cloudflare deploy`, and no builds for other branches.

Next.js bakes `NEXT_PUBLIC_*` values into the browser bundle at build time, so `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (and `NEXT_PUBLIC_GOOGLE_CLIENT_ID`, once Google sign-in has its own client) are build variables there. Server secrets such as `SUPABASE_SERVICE_ROLE_KEY` are Worker secrets, set with `npx wrangler secret put`. Trackr's own email (the trial-ending reminder and the daily digest) goes through Cloudflare Email Sending: the `send_email` binding `EMAIL` and the `EMAIL_FROM` sender, both in `frontend/wrangler.jsonc`, on a domain onboarded under **Email Service > Email Sending** in the dashboard. Without them those routes throw or answer 503. To deploy by hand, run `npm run deploy:cf` in `frontend/` with the same build variables set.

The build prerenders public pages such as `/`, `/login` and `/sitemap.xml` from Supabase. If Supabase does not answer, each read gives up after 10 seconds and the pages are built without their live numbers and job lists, so a database outage does not stop a deploy. They fill in at their next revalidation once Supabase answers again.

## Project structure

```
frontend/          Next.js app (src/app routes, src/components, src/lib, e2e/)
ingest/            board and seed lists, Python board discovery, tests
supabase/          migrations, Edge Functions (ingest lanes, monitors), pgTAP tests, local config
scripts/           one-time secret and role-password setup
.github/workflows  CI, backups (nightly), board discovery (weekly)
```

## Contact

Divyesh Challa · divyeshchallavgr@gmail.com
