# Alchimia Rădăcinilor

Romanian content site about essential oils and rituals, with doTERRA referral links: an aroma
quiz, step-by-step rituals, a journal, reviews, a double opt-in newsletter and a full admin. The
site does not sell anything and shows **no prices**: every product has a "Vezi prețul pe doTERRA"
button that opens the product on doTERRA (see [`docs/DECISIONS.md`](docs/DECISIONS.md) D-093).

> The catalogue ships with **demo data only** (flagged `isDemo`). No official product
> specifications are invented; see [Before launch](#before-launch).

- **Catalogue:** filters and facets, product pages (aroma profile, moments, usage and safety
  sections), instant search, saved products, doTERRA referral links with a click counter.
- **Discovery:** aroma quiz with explained recommendations, discovery by need and category,
  rituals, journal with product and ritual cards.
- **Accounts:** registration with email verification, password reset, preferences, saved
  rituals, consent management, newsletter preferences.
- **Admin (`/admin`):** dashboard, products (images, SEO, doTERRA link and link check),
  taxonomy, members, quiz editor with a live preview, rituals, journal, review moderation,
  newsletter (segments, CSV, Brevo campaigns), site settings and colours.
- **Compliance:** cookie consent before any analytics, first-party analytics only, no medical or
  therapeutic claims (validated in the admin), referral links disclosed next to every button,
  legal pages with placeholders for the owner.

## Contents

- [Tech stack](#tech-stack)
- [Local development](#local-development)
- [Environment variables](#environment-variables)
- [Database, migrations and seed](#database-migrations-and-seed)
- [Local copy of the live catalogue](#local-copy-of-the-live-catalogue)
- [First administrator](#first-administrator)
- [Image storage](#image-storage)
- [Email](#email)
- [Production deployment (Vercel + Postgres + S3)](#production-deployment-vercel--postgres--s3)
- [Hosting on Netlify (+ Neon Postgres)](#hosting-on-netlify--neon-postgres)
- [Self-hosting on one server (Oracle Cloud Always Free)](#self-hosting-on-one-server-oracle-cloud-always-free)
- [First data in production](#first-data-in-production)
- [Domain: alchimiaradacinilor.ro at hostgate.ro](#domain-alchimiaradacinilorro-at-hostgatero)
- [Scripts](#scripts)
- [Product photos and source images](#product-photos-and-source-images)
- [Newsletter templates](#newsletter-templates)
- [Project structure](#project-structure)
- [Before launch](#before-launch)

## Tech stack

| Area       | Choice                                                                        |
| ---------- | ----------------------------------------------------------------------------- |
| Framework  | Next.js 16 (App Router, React 19, Turbopack, `proxy.ts`)                      |
| Language   | TypeScript (strict)                                                           |
| Database   | PostgreSQL 16 with Prisma 7 (`prisma-client` generator, `@prisma/adapter-pg`) |
| Validation | Zod 4 — every form, action, route and setting                                 |
| UI         | Tailwind CSS 4 (design tokens in `src/app/globals.css`), Radix primitives     |
| Motion     | Motion (`framer-motion`, `LazyMotion`), respects `prefers-reduced-motion`     |
| Images     | `sharp` (validation + WebP re-encoding), local disk or S3-compatible storage  |
| Email      | Console (dev), Resend or SMTP (`nodemailer`)                                  |
| Tests      | Vitest (unit) + Vitest against a real Postgres (integration)                  |
| Tooling    | pnpm 10, ESLint 9, Prettier                                                   |

Architecture, content and design rules: [`CONTRIBUTING.md`](CONTRIBUTING.md). Decisions and their
reasons: [`docs/DECISIONS.md`](docs/DECISIONS.md). Progress: [`docs/PROGRESS.md`](docs/PROGRESS.md).
Audit results: [`docs/AUDIT.md`](docs/AUDIT.md). The former shop (cart, checkout, payments) is
documented in [`docs/archive/`](docs/archive/).

## Local development

Requirements: **Node.js ≥ 20.9** (22 LTS recommended), **pnpm 10**, **PostgreSQL 16**.

```bash
# 1. Dependencies (also runs `prisma generate`)
pnpm install

# 2. Environment
cp .env.example .env
#    set DATABASE_URL (and DATABASE_URL_TEST for integration tests)

# 3. Database
createdb alchimia                # or use Docker, see below
pnpm db:migrate                  # apply migrations
pnpm db:seed                     # taxonomy, quiz, settings + demo catalogue (idempotent)

# 4. An admin account (see "First administrator")
ADMIN_EMAIL=you@example.ro ADMIN_PASSWORD='a-long-password-2026' pnpm admin:create

# 5. Run
pnpm dev                         # http://localhost:3000 (admin at /admin)
```

A throwaway Postgres with Docker:

```bash
docker run -d --name alchimia-db -p 5432:5432 \
  -e POSTGRES_USER=alchimia -e POSTGRES_PASSWORD=alchimia -e POSTGRES_DB=alchimia postgres:16
docker exec alchimia-db createdb -U alchimia alchimia_test   # for integration tests
```

In development, emails are printed to the terminal (`EMAIL_PROVIDER=console`), including the
verification and password-reset links — so you can register and verify an account without an
email provider.

## Environment variables

Every variable is documented in [`.env.example`](.env.example); server variables are validated
at start-up by `src/lib/env.ts`.

| Variable                                                                                             | Required                | Purpose                                                                          |
| ---------------------------------------------------------------------------------------------------- | ----------------------- | -------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                                                       | yes                     | Postgres connection string                                                       |
| `DIRECT_DATABASE_URL`                                                                                | —                       | Non-pooled URL of a managed database, used by migrations only                    |
| `APP_URL`                                                                                            | yes in production       | Public base URL (canonical URLs, sitemap, emails, HSTS/CSP upgrade when `https`) |
| `AUTH_SECRET`                                                                                        | yes in production       | ≥ 32 random characters; signs unsubscribe links, salts IP pseudonyms             |
| `EMAIL_PROVIDER`, `EMAIL_FROM`                                                                       | for email               | `console` \| `resend` \| `smtp`, and the sender address                          |
| `RESEND_API_KEY` or `SMTP_*`                                                                         | with that provider      | Provider credentials                                                             |
| `EMAIL_FROM_CONTACT`                                                                                 | —                       | Sender for contact-form notifications (defaults to `EMAIL_FROM`)                 |
| `BREVO_API_KEY`, `BREVO_LIST_ID`, `BREVO_WEBHOOK_SECRET`                                             | for Brevo               | Mirror confirmed newsletter subscribers to a Brevo list                          |
| `STORAGE_DRIVER`                                                                                     | —                       | `local` (default), `s3` or `netlify`                                             |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PUBLIC_URL` | with `s3`               | Bucket and its public URL                                                        |
| `DATABASE_URL_TEST`                                                                                  | for integration tests   | A separate database (it is truncated by the tests)                               |
| `ADMIN_*`                                                                                            | for `pnpm admin:create` | First administrator                                                              |
| `SEED_DEMO`                                                                                          | —                       | `false` seeds without demo products, rituals and articles                        |

Site settings (brand, contact, sender name, SEO defaults, logo, social links, referral
disclosure, allowed doTERRA domains, legal versions, colours) are **not** environment variables:
they live in the database and are edited in **Admin → Setări**.

## Database, migrations and seed

- Schema: `prisma/schema.prisma`; migrations: `prisma/migrations/` (committed).
- `pnpm db:migrate` — create/apply migrations in development (`prisma migrate dev`).
- `pnpm db:deploy` — apply committed migrations in production (`prisma migrate deploy`).
- `pnpm db:seed` — idempotent: roles, categories, needs, aroma profiles, tags, the quiz, journal
  categories and default settings (settings are never overwritten), plus the demo catalogue.
  `SEED_DEMO=false pnpm db:seed` skips the demo brands, products, rituals and articles.
- `pnpm db:reset` — drop, re-migrate and re-seed (development only).
- Removing demo data later: delete rows where `isDemo = true` (products, brands, rituals,
  articles).
- `data/imports/` holds older exports of catalogue links and the quiz; read its
  [README](data/imports/README.md) before using them, and never run them against production.

## Local copy of the live catalogue

To make the local database match the live site, copy the catalogue and the quiz from production
**read-only** and load them into an empty local database. Nothing is ever written to production:
the dump runs in a read-only session, and Neon can serve it from a separate branch.

1. **Neon console → Branches → Create branch** from the production branch (a copy-on-write
   snapshot; it does not touch production). Copy the branch's **direct** connection string (no
   `-pooler` in the host). Delete the branch when you are done.
2. Dump only the catalogue and quiz tables — no users, reviews, subscribers, quiz results or
   analytics, so no personal data leaves production. `pg_dump` must be the same major version as
   the server or newer.

   ```bash
   export LIVE_URL='postgresql://…branch, direct…/neondb?sslmode=require'
   PGOPTIONS='-c default_transaction_read_only=on' pg_dump "$LIVE_URL" \
     --data-only --format=custom --no-owner --no-privileges \
     -t media_assets -t seo_meta -t categories -t brands -t tags -t needs -t aroma_profiles \
     -t ingredients -t products -t product_images -t product_ingredients -t product_tags \
     -t product_needs -t product_aroma_profiles -t product_relations -t kit_items \
     -t collections -t collection_products \
     -t quizzes -t quiz_questions -t quiz_answers -t quiz_answer_tags -t quiz_answer_needs \
     -t quiz_answer_aroma_profiles -t quiz_answer_product_types \
     -f live-catalog.dump
   ```

3. Rebuild the local database **without the demo seed** and load the dump:

   ```bash
   dropdb alchimia && createdb alchimia
   pnpm db:deploy                                   # schema only
   pg_restore --data-only --disable-triggers --no-owner -d "$DATABASE_URL" live-catalog.dump
   psql "$DATABASE_URL" -c 'UPDATE media_assets SET "createdById" = NULL'
   ```

   `--disable-triggers` needs a superuser (the Docker user above is one). The last line drops the
   links from images to the production accounts that uploaded them, which are not copied. Then
   create a local admin (`pnpm admin:create`). Product images stored on Netlify Blobs or a local
   disk in production are not copied: those products show their placeholder locally.

4. Keep `live-catalog.dump` out of git and delete it when it is no longer needed.

## First administrator

`pnpm admin:create` (command in [Local development](#local-development)) creates the account
(email marked verified) or promotes an existing one; with only `ADMIN_EMAIL` it grants the role to
an existing account. Optional: `ADMIN_FIRST_NAME`, `ADMIN_LAST_NAME`. Roles: `customer` and `admin`
(everything, including members and settings). The `editor` role still exists but currently has no
staff rights: the admin area is admin-only. Admins reach it from **Panou administrator** in
`/cont` and return with **Înapoi la cont**; everyone else gets a 404 on `/admin`.

## Image storage

Uploads (product photos, covers, review photos, logo, social images) are validated by their
bytes, resized and re-encoded to WebP without metadata.

- **`local`** (default): files go to `./storage/uploads` and are served by `/uploads/…`. Fine for
  development or a single long-lived server with a persistent disk. **Not** for Vercel.
- **`s3`**: any S3-compatible bucket (AWS S3, Cloudflare R2, Backblaze B2…). Set the `S3_*`
  variables; `S3_ENDPOINT` is only needed for non-AWS providers. The bucket (or a CDN in front of
  it) must serve files publicly at `S3_PUBLIC_URL`; that origin is automatically allowed by the
  image optimiser and the Content Security Policy. Give the access key only `PutObject`,
  `GetObject` and `DeleteObject` on that bucket.
- **`netlify`**: Netlify Blobs, served by `/uploads/…` (see the Netlify section).

## Email

Transactional emails: account verification, password reset, newsletter confirmation and
campaigns (with RFC 8058 one-click unsubscribe).

- **Development:** `EMAIL_PROVIDER=console` prints them to the terminal.
- **Resend:** `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, and verify the domain in Resend (DNS
  records below).
- **SMTP:** `EMAIL_PROVIDER=smtp` with `SMTP_HOST`, `SMTP_PORT` (587 STARTTLS or 465 TLS),
  `SMTP_USER`, `SMTP_PASSWORD` — e.g. the mailbox provided by your hosting.
- `EMAIL_FROM` must be an address on a domain the provider has verified, e.g.
  `noreply@alchimiaradacinilor.ro`. The display name and reply-to address are set in
  **Admin → Setări → Email**. Verifying a sending domain does **not** create a mailbox: set the
  reply-to to an address someone reads, or replies are lost.
- **Contact form:** messages go to the email in **Admin → Setări → Contact**, sent from
  `EMAIL_FROM_CONTACT` (e.g. `contact@alchimiaradacinilor.ro`, same verified domain) or
  `EMAIL_FROM`, with the visitor's address as Reply-To. They are not stored in the database.

### Newsletter marketing (Brevo)

Subscriptions, double opt-in, consent records and unsubscribes stay in the site's database. With
`BREVO_API_KEY` and `BREVO_LIST_ID` set, every confirmed subscriber is added to that Brevo list and
every withdrawal removes and blocklists the contact there; campaigns are designed and sent from
Brevo. Brevo's own unsubscribes, spam complaints and hard bounces come back through a marketing
webhook to `https://<domain>/api/newsletter/brevo` (header `X-Webhook-Secret:
<BREVO_WEBHOOK_SECRET>`; events _unsubscribed_, _spam_, _hard bounce_). Create the contact
attributes `SURSA_ABONARE` (text) and `DATA_ABONARE` (date) in Brevo to receive the subscription
source and date. Existing subscribers: `pnpm newsletter:sync` (dry run), then
`pnpm newsletter:sync --apply`. Brevo sends nothing by itself here: do not enable a Brevo welcome
or double opt-in automation, the site already sends the confirmation email.

If no provider is configured in production, the site says emails cannot be sent instead of
pretending, and newsletter campaigns are disabled.

## Production deployment (Vercel + Postgres + S3)

1. **Database** — create a managed PostgreSQL 16 database (Neon, Supabase, Vercel Postgres, AWS
   RDS…) in an EU region (e.g. Frankfurt). Use the connection string with SSL
   (`?sslmode=require`). If the provider offers a pooled and a direct URL, use the **pooled** one
   for `DATABASE_URL` in Vercel and the **direct** one when running migrations.
2. **Storage** — create a bucket (e.g. Cloudflare R2 or S3 in `eu-central-1`) with public read
   (or a public custom domain/CDN) and an access key limited to that bucket.
3. **Email** — create a Resend account (or use SMTP) and verify `alchimiaradacinilor.ro`.
4. **Vercel project** — import the Git repository (framework: Next.js; install command
   `pnpm install`; build command `pnpm build`). Region: `fra1` (Frankfurt), close to the
   database. Set the environment variables for **Production** (and Preview, with separate
   database and bucket):

   ```text
   DATABASE_URL=postgresql://…pooled…?sslmode=require
   APP_URL=https://alchimiaradacinilor.ro
   AUTH_SECRET=<openssl rand -base64 32>
   EMAIL_PROVIDER=resend
   EMAIL_FROM=Alchimia Rădăcinilor <salut@alchimiaradacinilor.ro>
   RESEND_API_KEY=re_…
   STORAGE_DRIVER=s3
   S3_ENDPOINT=https://<account>.r2.cloudflarestorage.com   # omit for AWS S3
   S3_REGION=auto                                           # or eu-central-1
   S3_BUCKET=alchimia-uploads
   S3_ACCESS_KEY_ID=…
   S3_SECRET_ACCESS_KEY=…
   S3_PUBLIC_URL=https://media.alchimiaradacinilor.ro
   ```

   `S3_PUBLIC_URL` and `APP_URL` are read at build time too (image optimiser, security headers):
   redeploy after changing them.

5. **Migrations** — `DATABASE_URL="postgresql://…direct…" pnpm db:deploy` before every deployment
   that adds a migration (or in the CI pipeline before `vercel deploy`), then
   [First data in production](#first-data-in-production) once.

Security headers, the nonce-based Content Security Policy and HSTS are sent automatically (HSTS
and `upgrade-insecure-requests` when `APP_URL` is `https`). Rate limits are kept in memory per
server instance — enough against casual abuse; for stronger guarantees on serverless, move
`SlidingWindowLimiter` to a shared store (e.g. Upstash Redis).

## Hosting on Netlify (+ Neon Postgres)

`netlify.toml` configures the build; Netlify's Next.js adapter is picked up automatically.
Uploaded images go to **Netlify Blobs** (`STORAGE_DRIVER=netlify`), served by `/uploads/…`.

1. **Database** — create a [Neon](https://neon.tech) project (PostgreSQL 16) in **AWS US East 2
   (Ohio)**: on the Free plan Netlify runs functions in Ohio (`cmh`), and the database must be
   next to them. (Netlify Pro can move functions to Frankfurt; then create the database in
   `aws-eu-central-1` instead.) Copy both connection strings: **pooled** (host contains
   `-pooler`) and **direct**.
2. **Site** — Netlify → _Add new project_ → _Import an existing project_ → GitHub → this
   repository, production branch as needed. In _Deploy Previews_ / _Branch deploys_ choose
   **none**: previews would use the production database.
3. **Environment variables** (Site configuration → Environment variables, or `netlify env:set`):

   ```text
   DATABASE_URL=postgresql://…-pooler…/neondb?sslmode=require
   DIRECT_DATABASE_URL=postgresql://…(no -pooler)…/neondb?sslmode=require
   APP_URL=https://<site>.netlify.app          # later https://alchimiaradacinilor.ro
   AUTH_SECRET=<openssl rand -base64 32>
   STORAGE_DRIVER=netlify
   EMAIL_PROVIDER=resend                        # or smtp + SMTP_*
   EMAIL_FROM=Alchimia Rădăcinilor <salut@alchimiaradacinilor.ro>
   RESEND_API_KEY=re_…
   ```

   `APP_URL` is read at build time too (security headers): trigger a new deploy after changing it.

4. **Deploy** — every push to the production branch builds on Netlify; production builds run
   `pnpm db:deploy` (with `DIRECT_DATABASE_URL`) before `pnpm build`.
5. **First data** — once, see [First data in production](#first-data-in-production).
6. **Domain** — add it under _Domain management_ (at Hostgate: `A @ 75.2.60.5`,
   `CNAME www <site>.netlify.app`), then set `APP_URL` to it and redeploy.

Limits to know: uploads are capped at 4 MB (Netlify request limit), rate limits are per function
instance (see above), and personal data is stored in the USA on the Free plan — say so in the
privacy policy (Neon and Netlify as processors).

## Self-hosting on one server (Oracle Cloud Always Free)

Alternative to Vercel with no monthly cost: the app, PostgreSQL and uploaded images
(`STORAGE_DRIVER=local`) on one Ubuntu 24.04 VM. Scripts are in [`deploy/`](deploy/).

1. **Server** — in Oracle Cloud create a Compute instance: image **Ubuntu 24.04**, shape
   **VM.Standard.A1.Flex** (Always Free, e.g. 2 OCPU / 12 GB), a public IPv4 address, and the
   public key `~/.ssh/alchimia_oracle.pub` (create it with
   `ssh-keygen -t ed25519 -f ~/.ssh/alchimia_oracle`). In the subnet's **Security List** add
   ingress rules for TCP **80** and **443** from `0.0.0.0/0`.
2. **Target** — write `ubuntu@<public ip>` to `deploy/.target` (git-ignored).
3. **Setup** — `bash deploy/deploy.sh setup` installs Node 22, pnpm, PostgreSQL 16, nginx and
   certbot, opens the firewall, creates the database, writes `/srv/alchimia/shared/.env` (random
   database password and `AUTH_SECRET`), a systemd service and daily backups to
   `/srv/alchimia/backups` (14 days; copy them off the server from time to time).
4. **First release** — `bash deploy/deploy.sh --seed` (later releases: `bash deploy/deploy.sh`).
   Each release is built on the server in `/srv/alchimia/releases/<timestamp>`, migrated, then
   `current` is switched and the service restarted; the last three releases are kept.
5. **DNS** — at Hostgate point `@` and `www` to the server with **A** records (see below, but use
   the server IP instead of Vercel's records), then `bash deploy/deploy.sh https`.
6. **Admin** — `ADMIN_EMAIL=… ADMIN_PASSWORD='…' bash deploy/deploy.sh admin`.
7. **Email** — edit `/srv/alchimia/shared/.env` on the server (`EMAIL_PROVIDER=smtp`, `SMTP_*`,
   `EMAIL_FROM`) and redeploy. `bash deploy/deploy.sh logs` shows the app log.

## First data in production

Once, from your machine, with the **direct** database URL (Vercel and Netlify; the self-hosted
server does this with `deploy.sh --seed` and `deploy.sh admin`):

```bash
DATABASE_URL="postgresql://…direct…" SEED_DEMO=false pnpm db:seed
DATABASE_URL="postgresql://…direct…" ADMIN_EMAIL=… ADMIN_PASSWORD='…' pnpm admin:create
```

Then log in at `/admin/setari` and fill in brand, contact, email sender, referral disclosure,
SEO defaults and legal versions.

## Domain: alchimiaradacinilor.ro at hostgate.ro

Keep the domain registered at Hostgate and point it to Vercel with DNS records. In the Hostgate
client area open the domain's **DNS management** (or the **Zone Editor** in cPanel if the domain
uses a Hostgate hosting package).

1. In Vercel: **Project → Settings → Domains**, add `alchimiaradacinilor.ro` and
   `www.alchimiaradacinilor.ro`; choose which one redirects to the other (recommended: `www` →
   apex). Vercel shows the exact records to create — **use the values it shows**; at the time of
   writing they are:

   | Type  | Host / name | Value                  | TTL  |
   | ----- | ----------- | ---------------------- | ---- |
   | A     | `@`         | `76.76.21.21`          | 3600 |
   | CNAME | `www`       | `cname.vercel-dns.com` | 3600 |

2. Remove any other `A`/`AAAA` record on `@` and any old `www` record (e.g. pointing to a
   Hostgate hosting server) — they would conflict.
3. **Do not touch the `MX` records** if your mailboxes (e.g. `salut@alchimiaradacinilor.ro`) are
   hosted at Hostgate.
4. **Email sending (Resend)** — add the records Resend shows when you add the domain; they look
   like this (they live on a `send` subdomain, so they do not affect your mailboxes):

   | Type | Host / name         | Value                                                       |
   | ---- | ------------------- | ----------------------------------------------------------- |
   | MX   | `send`              | `feedback-smtp.eu-west-1.amazonses.com` (priority 10)       |
   | TXT  | `send`              | `v=spf1 include:amazonses.com ~all`                         |
   | TXT  | `resend._domainkey` | `p=…` (DKIM key, copy it from Resend)                       |
   | TXT  | `_dmarc`            | `v=DMARC1; p=none; rua=mailto:dmarc@alchimiaradacinilor.ro` |

   If the apex already has an SPF record (from the Hostgate mailbox), keep a **single** SPF record
   on `@` — do not add a second one. Tighten DMARC to `p=quarantine` once reports look clean.

5. **Images domain (optional)** — for `media.alchimiaradacinilor.ro` on R2/S3, add the `CNAME`
   the storage provider gives you and set `S3_PUBLIC_URL` accordingly.
6. Wait for propagation (minutes to a few hours). Vercel issues the HTTPS certificate
   automatically once the records resolve. Then check `https://alchimiaradacinilor.ro`,
   `/robots.txt` and `/sitemap.xml`, and submit the sitemap in Google Search Console.

Alternative: change the domain's nameservers at Hostgate to Vercel's (`ns1.vercel-dns.com`,
`ns2.vercel-dns.com`) and manage all records in Vercel — then recreate the mail records there
first.

## Scripts

| Script                  | What it does                                                  |
| ----------------------- | ------------------------------------------------------------- |
| `pnpm dev`              | Development server                                            |
| `pnpm build`            | Production build                                              |
| `pnpm start`            | Serve the production build                                    |
| `pnpm check`            | Typecheck, lint, format check and unit tests                  |
| `pnpm test`             | Unit tests                                                    |
| `pnpm test:integration` | Integration tests against `DATABASE_URL_TEST` (truncated)     |
| `pnpm lint` / `format`  | ESLint / Prettier                                             |
| `pnpm db:migrate`       | Create/apply a migration in development                       |
| `pnpm db:deploy`        | Apply migrations in production                                |
| `pnpm db:seed`          | Seed (idempotent); `SEED_DEMO=false` skips the demo catalogue |
| `pnpm db:reset`         | Drop, re-migrate and re-seed (development)                    |
| `pnpm db:studio`        | Prisma Studio                                                 |
| `pnpm admin:create`     | Create or promote an administrator                            |
| `pnpm newsletter:sync`  | Mirror subscribers to Brevo (dry run; `--apply` to push)      |
| `pnpm images:products`  | Product photos from the original product images (see below)   |

Integration tests apply the migrations to `DATABASE_URL_TEST` themselves before running and
truncate its tables between tests — never point it at a database you care about.

## Product photos and source images

Original photos never go into the repository: they are large, and some are third-party images
whose use must be cleared first. Keep them in **`storage/source-images/`**, which is git-ignored
(the whole `/storage/` folder is) and must be filled by hand on each machine:

- `storage/source-images/` — product originals read by `pnpm images:products`.
- `storage/source-images/newsletter/<slug>.webp` — product photos for the newsletter emails.

Nothing here is served directly: what the site shows is uploaded through **Admin → Produse →
Imagini** and the other admin image fields (see [Image storage](#image-storage)).

`pnpm images:products` turns those originals into 2000×2000 WebP photos in one consistent style
(same camera, light, scale and baseline). The originals are only read.

- `scripts/product-images/manifest.ts` lists every original with its product name and quantity
  (taken from the filename), the matching product slug, a suggested alt text and the scene; the
  photography direction shared by all images is `STYLE` in the same file.
- `pnpm images:products --prepare` writes, per product, what the image model receives — the
  product in place (`input.png`), the edit mask (`mask.png`) and the prompt — to
  `storage/product-images/work/` for review. No API call.
- `pnpm images:products` (needs `OPENAI_API_KEY`) sends each prepared image to the OpenAI image
  edit API, which paints a **generated botanical background** around the product; the original
  product pixels are then put back on top, so the bottle, cap, label and logo are exactly those of
  the source image. Output: `storage/product-images/<ProductName>_<Quantity>_2000x2000.webp`.
  `--only lavender,lemon` limits the run, `--force` regenerates existing files.
- `pnpm images:products --studio` needs no API key: the original product on a plain warm-paper
  backdrop with a soft shadow, to `storage/product-images/studio/`. `--kit` and `--category` put
  several products in one studio shot (kit photos, category tiles).
- Review each result, then upload it to its product in **Admin → Produse → Imagini** (position 0
  is the thumbnail used by cards). Products marked `productSlug: null` in the manifest do not
  exist in the catalogue yet.

> **Image rights.** The originals are doTERRA's official product photos, and the results combine
> them with a generated background, i.e. they are edited versions of doTERRA's images. Before
> publishing any of them, the owner must check doTERRA's rules for Wellness Advocates on using and
> modifying their product images and logos (and whether edited or AI-composited images are
> allowed). Photos downloaded from other sites (Facebook, Google Images) must not be used without
> the author's permission.

## Newsletter templates

`newsletters/src/build.mjs` generates the Brevo campaign HTML in the site's design;
`newsletters/brevo/` holds the committed result and `subiecte.txt` the subjects and preheaders.
The emails show no prices: product cards link to our product pages (`/produs/<slug>`), from where
visitors go on to doTERRA, so every slug in `build.mjs` must exist on the live site.

- `node newsletters/src/prepare-images.mjs` — email-sized JPG/PNG from
  `storage/source-images/newsletter/` and `public/og-default.png`, to `newsletters/images/`.
- `node newsletters/src/build.mjs` — local preview to `newsletters/preview/` (sample name, local
  images).
- `IMG_BASE=https://img.mailinblue.com/<account>/images/content_library/original node newsletters/src/build.mjs`
  — the Brevo version, with Brevo tags and the images already uploaded to Brevo; their hosted
  names are in `newsletters/src/brevo-urls.json`.

`newsletters/images/` and `newsletters/preview/` are build output and git-ignored.

## Project structure

```
prisma/               schema, migrations, seed (data in prisma/seed/data)
data/imports/         older catalogue/quiz exports (reference only, see its README)
newsletters/          Brevo campaign templates and their build scripts
public/               static files (default social image)
scripts/              create-admin, newsletter sync, product photos
src/app/              routes only: (site) pages, admin, api, sitemap, robots, uploads
src/features/<x>/     UI + server actions per domain (catalog, quiz, routines, admin, …)
src/services/         business logic and data access (server-only), pure modules with tests
src/validation/       Zod schemas shared by forms, actions, routes and settings
src/lib/              infrastructure: db, env, dates, seo, security headers, storage, email
src/components/       design-system primitives, layout, motion, botanical illustrations
tests/integration/    service tests against a real database
docs/                 PROGRESS, DECISIONS, AUDIT, PIVOT_PLAN, FINAL-REPORT; archive/ for the shop
```

## Before launch

See [`docs/FINAL-REPORT.md`](docs/FINAL-REPORT.md) for the full list. In short: real products
(names, photos, official specifications, usage and safety texts from the producers) with their
doTERRA referral links, the owner's details and a legal review of the terms, privacy and cookie
policies and the referral disclosure (the gaps are marked "[De completat: …]" on those pages),
cleared rights for every product image (see [Image rights](#product-photos-and-source-images)),
and production credentials (database, storage, email).
