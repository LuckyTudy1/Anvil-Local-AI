# Halden

A bespoke web design studio, and the platform that runs it: marketing site,
booking system, client portal, hosting and maintenance operations, and an
internal admin console.

Built with Next.js 15 (App Router), TypeScript, Tailwind v4, Prisma and
PostgreSQL.

---

## The one rule

**Nothing on the public site may state a fact about the business that isn't
true.**

An earlier draft of this project filled the marketing pages with invented
clients, testimonials attributed to named people who don't exist, and
statistics — "94 projects delivered", "£11.4m client revenue attributed",
"Est. 2019", "97% annual renewal". All of it is gone, and the codebase is now
built to make putting it back harder than leaving it out:

- `src/content/work.ts` — case studies. **Empty.** The type is there; add real
  work when you have it, with the client's written permission and figures from
  their own analytics.
- `src/content/site.ts` — testimonials are **empty**; the homepage hides the
  section entirely while they are. The file header sets out what copy is and
  isn't allowed here.
- `src/lib/brand.ts` — legal name, company number, location, founding year and
  phone number are read from the environment and **hidden when unset**, rather
  than defaulted to something plausible. This includes the schema.org data
  search engines index.
- `prisma/seed.ts` — creates the admin account, booking hours and rate card.
  **No clients, projects, invoices or hosting accounts.** Seeded demo data is
  indistinguishable from real records once it's in the database.
- Rates with no denominator return `null`, not `0` or `100`. A studio with no
  hosting accounts does not have 100% retention — the dashboard says `—`.

The business model is trust-first: clients see their finished website before
paying anything. A site that lies about its track record while making that
argument is worse than useless.

---

## Getting started

```bash
npm install
cp .env.example .env          # then fill in DATABASE_URL, AUTH_SECRET, ADMIN_PASSWORD
npx prisma db push
npm run db:seed
npm run dev
```

Then sign in at `/admin/sign-in` with `ADMIN_EMAIL` / `ADMIN_PASSWORD`.

The console will be empty. That is correct — the first record appears when
somebody submits the booking form at `/book`.

### Requirements

- Node 20+
- PostgreSQL 14+

Everything else is optional. Without a Resend key emails print to the console
and are logged to the `EmailLog` table; without Google credentials, calendar
sync is skipped and uploads fall back to local disk. Booking works either way.

---

## Before you launch

| Task | Where |
| --- | --- |
| Set a real `AUTH_SECRET` (`openssl rand -base64 48`) | `.env` |
| Change `ADMIN_PASSWORD` from anything used in development | `.env` |
| Fill in the brand facts you can substantiate — leave the rest blank | `.env` |
| Point `NEXT_PUBLIC_SITE_URL` at the live domain | `.env` |
| Add a Resend key and verify the sending domain | `.env` |
| Connect Google Calendar and Drive if you want sync | `.env` |
| Have a solicitor review the privacy notice and terms | `src/app/(marketing)/legal/` |
| Set your real prices | `src/lib/pricing.ts` |
| Set your booking hours | `/admin/availability` |

**Do not fill the blank brand fields with placeholders.** `NEXT_PUBLIC_FOUNDED`
left empty removes "Est." from the site, the emails and the structured data.
Setting it to a year you didn't start trading is a claim, and one search engines
will repeat on your behalf.

---

## How the business works, in code

The commercial model is unusual, so it is worth stating where it lives:

1. **The brief** (`/book`) — five steps, drafts saved to `sessionStorage`,
   uploads sent as you go. Creates a `Client`, `Brief`, `Project`, `User` and
   `Appointment` in one transaction.
2. **Discovery, design, build, preview, revisions** — free. Every stage carries
   its commercial position in `src/lib/pipeline.ts` (`STAGE_COMMERCIAL`), which
   is the single definition the portal, the pipeline board and the emails all
   read from, so they cannot drift into telling a client different things.
3. **Final review** — the first moment money is discussed.
4. **Invoicing** — externally. **This platform takes no payments.** There is no
   checkout, no card handling, no payment provider SDK. `Invoice` rows are
   *records* of documents raised in an accounting system, so the studio can see
   money owed alongside the work. Marking one paid changes reporting, not money.

### Booking and time

`src/lib/availability.ts` is the whole slot engine. Studio hours are published
as wall-clock times in `STUDIO_TIMEZONE`; each slot is built in that zone,
converted to a UTC instant once, and re-rendered in the viewer's zone. UTC is
the only stored truth. DST is handled by `@date-fns/tz`.

The server re-validates the chosen slot inside the same transaction that writes
the appointment — the client's calendar can be stale, raced or tampered with,
and only that check counts.

### Authentication

Custom, in `src/lib/auth.ts`. Clients sign in with a six-digit code emailed to
them (single-use, 15 minutes, five attempts, optional order number as a second
factor). Admins use a password hashed with scrypt at current OWASP parameters.
Sessions are signed JWTs in httpOnly cookies with a `tokenVersion` claim, so
revoking every session for a user is one database write.

> **Deviation from the original brief:** this replaces NextAuth/Clerk. The
> reasons were a passwordless flow tailored to an audience who sign in perhaps
> four times per project, no external service dependency, and avoiding a beta
> dependency in the security-critical path. It is ~180 lines and does less, on
> purpose. Swapping in Auth.js later means reimplementing `getSession`,
> `requireClient` and `requireAdmin` against the same contract.

### Multi-tenancy

Every portal query takes the client id from the **session**, never from a URL
parameter — see `src/server/portal-queries.ts`. There is no portal route that
accepts an arbitrary client id, which removes a category of authorisation bug
rather than defending against it in each handler.

---

## Layout

```
prisma/
  schema.prisma          Data model. Money is integer pence throughout.
  seed.ts                Admin, hours, rate card. No fabricated clients.
scripts/
  build-brand-assets.ts  Generates public/brand/*.svg from one source of truth.
src/
  app/
    (marketing)/         Public site
    (auth)/              Client and admin sign-in
    (portal)/dashboard/  Client portal
    (admin)/admin/       Studio operations console
    book/                Booking flow + server action
    api/                 Slots, uploads
  components/
    brand/               Logo, drawn as vector paths
    ui/                  Design system: buttons, fields, charts, states
    marketing/ booking/ portal/ admin/
  content/               Editable copy — work.ts, site.ts
  lib/                   availability, auth, pricing, pipeline, email, google
  server/                Query layers (server-only)
```

### Design system

`src/app/globals.css` holds the tokens; `/system` renders the live components
with documentation. Warm archival palette — paper, ink, and a single oxide
accent used sparingly enough that it always means something. No gradients as
surfaces, no stock photography anywhere: case-study plates are generated
deterministically from the study's slug.

The identity is drawn as vector paths in `src/lib/brand.ts` — a post-and-beam
mark and a constructed wordmark sharing one skeleton. Run
`npx tsx scripts/build-brand-assets.ts` to regenerate `public/brand`.

---

## Integrations

**Google Calendar and Drive** are implemented directly against the REST APIs
with a service-account JWT assertion (`src/lib/google/auth.ts`) rather than via
the `googleapis` package — four endpoints don't justify 50MB and a discovery
layer. Both degrade silently: a Calendar outage must never stop a client
booking.

**Email** goes through Resend over HTTP. Templates are in
`src/lib/email/templates.ts`; the chrome is in `layout.ts`, where the Halden
mark is drawn **in table cells** so it survives Outlook and Gmail, which strip
SVG.

---

## Commands

```bash
npm run dev          # development server
npm run build        # prisma generate && next build
npm run typecheck    # tsc --noEmit
npm run db:push      # sync schema without a migration
npm run db:migrate   # create a migration
npm run db:seed      # admin, hours, rate card
npm run db:studio    # Prisma Studio
```

---

## Deploying

Recommended stack, all free at low volume: **Vercel** (app) + **Neon** (Postgres)
+ **Vercel Blob** (uploads) + **Resend** (email).

### 1. Database — Neon

Create a project at neon.tech, copy the pooled connection string. It looks like
`postgresql://user:pass@ep-xxx-pooler.region.aws.neon.tech/neondb?sslmode=require`.
Use the **pooled** one — serverless functions open a lot of short connections.

### 2. App — Vercel

Import the GitHub repo at vercel.com/new. Framework detection handles the rest;
the build command is already `prisma generate && next build`.

Set these environment variables before the first deploy:

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | The Neon pooled string |
| `AUTH_SECRET` | `node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"` |
| `NEXT_PUBLIC_SITE_URL` | `https://your-domain.com` |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Your admin login |
| `EMAIL_FROM`, `RESEND_API_KEY` | From Resend, once the domain is verified |
| `NEXT_PUBLIC_*` brand facts | Only the ones you can substantiate — see above |

### 3. Uploads — Vercel Blob

In the Vercel project: **Storage → Create Database → Blob**, then connect it.
Vercel injects `BLOB_READ_WRITE_TOKEN` automatically; nothing else to do.

Skipping this doesn't break the site, but uploads will return an error until
it's configured — `lib/storage.ts` refuses to write to a serverless filesystem
rather than silently losing files.

### 4. Create the schema and admin account

Once deployed, from your own machine with `DATABASE_URL` pointed at Neon:

```bash
npx prisma db push
npx prisma db seed
```

### 5. Domain and email

Add your domain in Vercel (Settings → Domains) and follow the DNS instructions.
Verify the same domain in Resend so booking confirmations don't land in spam.

### Notes for other hosts

- **Railway, Render, Fly.io** all work and give you a persistent disk, so the
  local-disk upload backend is viable — remove the production guard in
  `lib/storage.ts` if you go that route.
- **Netlify** has the same read-only filesystem as Vercel, so it needs Blob,
  Drive or an S3 adapter.
- Rate limiting is in-process (`lib/rate-limit.ts`). Across several instances
  each keeps its own counters, which loosens the effective limit. Swap the Map
  for Redis if that matters.

## Adding your first case study

When you finish a project and the client agrees to publish:

1. Get their permission **in writing**, including the figures and the quote.
2. Take the numbers from their analytics, not from memory.
3. Add an entry to `CASE_STUDIES` in `src/content/work.ts`.
4. Add their testimonial to `TESTIMONIALS` in `src/content/site.ts`, quoted
   verbatim and approved by them.

The work index, plates, detail pages and homepage sections all pick it up with
no other changes. The empty states disappear on their own.
