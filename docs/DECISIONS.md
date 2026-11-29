# Decisions

Architecture decision log. Newest entries at the bottom of each phase. Each entry:
context → decision → consequences.

## Phase 1 — Foundation

### D-001 · Project guide and defaults

The project started from an empty repository. Architecture, content and design rules
are written down in `CONTRIBUTING.md`; the proposed defaults (D-003, D-004, D-010)
were adopted.

### D-002 · Stack

Next.js 16 (App Router) + TypeScript strict (`noUncheckedIndexedAccess`) +
PostgreSQL 16 + Prisma 7.10 + Zod 4 + Tailwind 4 + Radix + Motion + Vitest.
npm's `prisma@latest` tag pointed at an 8.0 release candidate, so the stable 7.10
is pinned. ESLint stays on 9 because `eslint-config-next` 16 targets it.

Prisma 7 specifics: `prisma.config.ts` holds the datasource URL (loaded with
`dotenv`), the client is generated to `src/generated/prisma` (git-ignored,
regenerated on `postinstall`), and it connects through `@prisma/adapter-pg`.

### D-003 · One SKU per product (no variants)

Product carries its own SKU, price and stock as specified. If the same oil is later
sold in several sizes, add a `ProductVariant` table and point cart/order/wishlist
items at it — ideally before real orders exist.

### D-004 · Better Auth tables in the first schema

`User`, `Session`, `Account`, `Verification` follow Better Auth's schema so the auth
phase needs no reshaping of `User`. Roles are a `Role` table + `UserRole` join;
permissions are mapped from role keys in code.

### D-005 · Money in integer bani

All amounts are `Int` minor units. `formatMoney` formats at the edge; `toMinor`
converts user input via exponent shifting to avoid float drift (1.005 → 101).

### D-006 · Derived values are not stored

- **discount** = `compareAtPrice − price` (computed by the pricing service).
- **thumbnail** = `ProductImage` at `position = 0` (`@@unique([productId, position])`).
- **category / subcategory**: a product points at its most specific category; the
  top-level category is read from the tree, so the two can never disagree.

Exception: `Product.rating` and `Product.reviewCount` are cached aggregates (needed
for sorting/filtering listings) that the review service must recompute when a
review is approved/rejected/removed.

### D-007 · Shared `SeoMeta` and `MediaAsset` tables

SEO fields live in one `SeoMeta` table referenced 1:1 by Product, Category, Brand,
Collection, Routine, Article and ArticleCategory — adding an SEO field is one change.
Every uploaded file is a `MediaAsset`, referenced by product images, logos, covers
and OG images.

### D-008 · `Product.attributes` JSON for type-specific specs

Per-type details (volume, diffuser capacity…) go in a JSON column validated by a
Zod schema per `productType` (`src/validation/product.ts`). A field that needs
filtering or sorting gets promoted to a real column.

### D-009 · Quiz scoring beyond tags

Besides `QuizAnswerTag` (weighted, weights may be negative), answers can score
needs and aroma profiles directly via `QuizAnswerNeed` / `QuizAnswerAromaProfile`,
so these taxonomies are not duplicated as tags.

### D-010 · Demo data

Fictional brands ("Botanica Demo", "Atelierul Demo") and demo products are flagged
`isDemo`. No official specs (volumes, compositions, certifications) are invented;
`attributes` is left empty and usage/safety text is an explicit placeholder. Sample
subcategories (Citrice, Frunze și ierburi, Flori, Flacoane și roll-on, Călătorie)
exist to exercise the category tree.

### D-011 · Snapshots on orders

`OrderItem` and `OrderAddress` copy name, SKU, price and address at purchase time.
This is the legal record of the sale, not duplicated catalogue data.

### D-012 · Database CHECK constraints in migration SQL

Prices ≥ 0, `compareAtPrice > price`, stock ≥ 0, ratings 1–5, quantities > 0,
coupon percentages 1–100, no self-referencing kits/relations/categories. Prisma's
schema cannot express these, so they are appended to the init migration.

### D-013 · Site settings as validated key/value

`SiteSetting(key, value Json)` with a Zod registry in `src/validation/settings.ts`.
New settings need no migration; invalid stored JSON falls back to defaults.

## Phase 2 — Design system and layout

### D-014 · Semantic tokens, AA-checked

Colour tokens are semantic (`paper`, `ink`, `forest`, `clay`…). Every text/background pair used
for text was checked for WCAG AA; `sage` and `ochre` are decorative only (ochre ≥ 3:1 for stars).

### D-015 · Radix primitives + CSS animations for overlays; Motion for scroll/ambient

Dialogs, drawers, menus, tabs and accordions use Radix (focus management, ARIA) animated with
CSS keyframes via `data-state`, which the global reduced-motion rule neutralises. Motion is used
for scroll reveals, stagger, parallax and ambient botanical elements. Motion's own
`useReducedMotion` reads `matchMedia` during the first client render (hydration mismatch), so a
`useSyncExternalStore`-based `usePrefersReducedMotion` is used and elements are never swapped.

### D-016 · Storefront renders dynamically for now

`(site)/layout.tsx` sets `dynamic = "force-dynamic"`: stock and prices are always fresh and builds
do not need a database. Caching (Cache Components / tags) is revisited in the performance phase.

### D-017 · No section-wide `loading.tsx`

A loading boundary makes the response stream, and a streamed `notFound()` can only answer
200 + noindex. Routes that can 404 (categories, products) therefore have no `loading.tsx` above
them; they use in-page `<Suspense>` after their `notFound()` checks, keeping real 404 statuses.

### D-018 · Route group `(site)` for the storefront chrome

Header/footer live in `(site)/layout.tsx`; the root `not-found.tsx` renders the same `SiteChrome`
for unmatched URLs. A future admin area can get its own layout without the storefront chrome.

### D-019 · Placeholder pages instead of dead links

Every navigation target that a later phase builds exists now as a noindex "în pregătire" page with
useful next steps. Category URLs are validated against the tree (invalid ones 404).

### D-020 · Pure modules separate from data access

Pure logic (e.g. `category-tree.ts`) lives in its own module with tests; data-access modules
(`categories.ts`) import `server-only` and the DB client. Client components import only pure modules.

## Phase 3 — Catalogue and search

### D-021 · Listing logic in memory over light rows

A listing loads light rows for its scope (id, price, rating, stock, taxonomy slugs) in one query;
filtering, sorting, disjunctive facet counts and pagination run in a pure, tested module
(`services/catalog/listing.ts`); only the current page's cards are then fetched. This keeps facet
counts consistent with results and the logic fully testable. It suits a boutique catalogue (up to
a few thousand products). Scaling path: move filters to SQL `where` + `groupBy` facet queries
behind the same `CatalogFilters` interface.

### D-022 · Search as an in-memory index with pluggable sources

The engine is pure (`services/search/engine.ts`); sources (`services/search/sources/*`) return
`SearchDocument`s and are registered in `services/search/index.ts`. The index is rebuilt at most
every 60 s. Synonyms are expanded at index time so multi-word pairs work. Scaling path: Postgres
full-text search with `unaccent`, or a hosted search service, behind the same API.

### D-023 · Romanian URL parameters, noindex for filtered variants

Filter params are Romanian (`categorie`, `nevoie`, `aroma`, `eticheta`, `brand`, `pret_min`,
`pret_max`, `rating`, `stoc`, `sortare`, `pagina`), multi-values comma-separated and sorted for
stable URLs. Filtered/sorted pages are `noindex, follow` with a canonical to the base listing.

### D-024 · Markdown for editorial fields

Descriptions, usage and safety text are Markdown rendered with `react-markdown` (raw HTML
skipped), so editors can format text without HTML injection risk.

### D-025 · Related products: curated first, then similarity

`ProductRelation` rows come first; remaining slots are filled by a similarity score over shared
needs (×3), aroma profiles (×2), tags (×1) and category (×1), excluding out-of-stock items. The same
scorer powers cart suggestions.

### D-026 · `typecheck` runs `next typegen` first

Route-aware types (`PageProps<"/produs/[slug]">`) are generated by Next; the script runs
`next typegen && tsc --noEmit` so it works on a clean checkout.

## Phase 4 — Cart and wishlist

### D-027 · Guest carts in the database behind a cookie token

Guest carts are rows in `carts` identified by an opaque, random, httpOnly cookie token rather
than client-side storage. Totals are always computed on the server from current prices and
stock, the cart survives reloads and devices sharing the cookie, and merging on login is a
single transaction. Expired guest carts (60 days) need a periodic cleanup.

### D-028 · Cart loads client-side through a server action

The provider fetches the cart on mount instead of reading cookies in the layout, so pages keep
no per-user data in their HTML (ready for caching later). The header counter appears after load.

### D-029 · Stock is enforced at write time and re-checked at read time

Adding clamps the stored quantity to stock (with a notice). If stock drops later, reads flag the
line (`quantity-reduced`, `out-of-stock`, `unavailable`) and totals use the purchasable quantity.
Final reservation/decrement belongs to checkout.

### D-030 · Free-shipping threshold uses the subtotal after discounts

This prevents a discount code from pushing an order below the threshold while still shipping for
free. A free-shipping coupon is modelled as a discount rule with `freeShipping: true`.

### D-031 · Guest wishlist in localStorage

Wishlists are low-stakes and need no server round-trip for guests, so they live in the browser
(ids only). Signed-in users get the `wishlists` table; the merge function is pure and tested.

## Phase 5 — Accounts and consent

### D-032 · Custom authentication instead of Better Auth (supersedes D-004)

Requirements (split names, two consents with records, verification before ordering, cart and
wishlist merge, Romanian copy, precise rate limits) touch every step of the flow. A small custom
layer on the existing tables (`sessions`, `accounts`, `verifications`) is fully testable and has no
framework coupling. `User.name` became `firstName`/`lastName`; `emailVerified` became
`emailVerifiedAt`.

### D-033 · Session and token storage

Session cookies carry a random 256-bit token; only its SHA-256 hash is stored, so a database leak
does not yield usable sessions. One-time tokens are hashed too and are single-use; issuing a new
one invalidates the previous link. Email verification requires a click (POST) so link scanners
cannot consume the token.

### D-034 · CSRF protection

Every state change is a Server Action: Next.js only accepts POST for actions and rejects requests
whose Origin does not match the Host. Auth cookies are SameSite=Lax and httpOnly. The only route
handler (`/api/search`) is a read-only GET.

### D-035 · Rate limiting in memory

Sliding-window limiters per process (`services/auth/rate-limit.ts`). Adequate for a single
instance; swap the store for Redis/Upstash behind the same interface when scaling out. Limits count
only requests that pass validation for registration, so fixing typos never locks a user out.

### D-036 · Email is never faked

`sendEmail` returns `sent | logged | disabled | failed`. The console provider is refused in
production; half-configured providers are reported as disabled. Actions surface delivery problems
honestly (e.g. registration says the confirmation email could not be sent).

### D-037 · Consent purposes

`PRIVACY_POLICY` (required at sign-up), `NEWSLETTER` (the optional email-marketing checkbox) and
`PERSONALIZATION` (using account activity for recommendations, off by default). Records are
append-only; the current state is the latest record per purpose. The newsletter subscriber row
mirrors the NEWSLETTER consent and becomes active when the email is verified.

### D-038 · Guards at three levels

`proxy.ts` does an optimistic cookie-presence redirect (keeps the requested path); layouts and
pages call `requireUser`/`requirePermission`; every action calls them again. Non-staff get a 404
for `/admin` so the area is not advertised.

### D-039 · Integration tests on a real database

`pnpm test:integration` migrates `DATABASE_URL_TEST`, truncates tables between tests and exercises
services against PostgreSQL (constraints, transactions and unique indexes are part of the logic).

## Phase 6 — Recommendations and quiz

### D-040 · A single rule-based engine

Quiz, need pages, account recommendations and (later) homepage/routines/articles all call
`recommendProducts` / `rankProfiles`. Scores are sums of weight × engine multiplier × product
relevance (aroma intensity normalised to 3). No randomness; explanations are generated from the
largest positive contributions, so the customer always sees why.

### D-041 · Weights in data, multipliers in settings

Answer → need/aroma/tag/product-type weights (negative allowed) and budget ceilings live in quiz
tables; the engine's global multipliers and budget penalty are the `recommendation` SiteSetting.
Changing either changes results without code changes (admin UI in Phase 12).

### D-042 · Budget as a penalty, not a filter

A product above the chosen budget loses `budgetPenalty` points (default 12), so exact matches
within budget win while a strong match slightly above budget can still appear if nothing else fits.

### D-043 · Guest quiz results

Guests' results are stored with a random httpOnly `ar_quiz` id; only that browser (or the account
after sign-in) can open them. Results store a snapshot of rank, score and reason.

### D-044 · Personal context only with consent

Wishlist, saved-routine and purchase signals are loaded only when the latest PERSONALIZATION
consent is granted. Purchased products are excluded ("already owned").

## Phase 7 — Routines and journal

### D-045 · Article content is Markdown with line embeds

Articles are stored as Markdown and rendered with react-markdown without raw HTML (no XSS surface).
A paragraph consisting only of `{{produs:slug}}` or `{{rutina:slug}}` becomes a live product or
routine card; unknown or unpublished slugs are silently dropped. The admin editor (Phase 12) will
write the same format.

### D-046 · One dynamic segment under /jurnal

`/jurnal/[slug]` resolves a journal category first, then an article, so both `/jurnal/uleiuri` and
`/jurnal/<article>` stay short. Category and article slugs must not collide: the seed respects this and
the admin forms (Phase 12) must reject a clash.

### D-047 · Routine → cart adds one of each available product

The button adds quantity 1 of every active, in-stock product not already in the cart and never
changes quantities the customer already chose. Skipped products are named with the reason. Stock
and prices are re-read on the server.

### D-048 · Routines and articles share the recommendation engine

Need pages rank routines and articles with `rankProfiles` using the same weights as products, so
one tuning surface (the `recommendation` setting) affects all content.

## Phase 8 — Homepage

### D-049 · The hero heading is the LCP and is never hidden

Scroll reveals start at opacity 0 and wait for hydration, which would delay Largest Contentful
Paint. The hero heading is therefore static; supporting text uses a CSS-only entrance that starts
at first paint (`animate-rise`, disabled with reduced motion). A hero photo, when configured, is
the LCP instead and is requested with high priority.

### D-050 · Editorial homepage content lives in a setting

The hero photo and "Cele 5 esențiale" (product slugs + short aroma notes) are the `homepage`
SiteSetting, editable later from admin settings (Phase 12). Everything else on the homepage is
derived from the catalogue and content (featured flags, product counts, publish dates).

### D-051 · Social proof is real or absent

The homepage shows only approved reviews from customers, with first name + last initial; there
are no written testimonials and no embedded social feed. Sections without data are hidden rather
than filled with placeholders.

## Phase 9 — Checkout, orders and coupons

### D-052 · One pricing path, and the customer's total is a precondition

The cart, the checkout summary and `placeOrder` all price through `buildQuote` → `priceOrder`. The
client never sends prices; it sends the total it displayed, and the order is refused (with fresh
totals) when the server's total differs. No silent price changes.

### D-053 · Stock is decremented with a conditional update inside the order transaction

`UPDATE … SET stock = stock - q WHERE stock >= q AND active` per line; any line that fails aborts
the whole transaction. Concurrent buyers of the last item get exactly one order. The cart row is
locked first so a double submit produces one order; the coupon row is locked so usage limits hold.

### D-054 · Order numbers from a per-year counter table

`AR-<year>-<6 digits>` from `order_counters`, incremented inside the order transaction (no gaps
from rolled-back orders; the year follows Europe/Bucharest). A counter table is used instead of a
Postgres sequence because Prisma migrations manage it like any other table.

### D-055 · Delivery methods and payment options are settings, not tables

They are few, edited rarely and snapshotted on every order (`shippingMethodCode/Name`,
`paymentMethod`), so a SiteSetting is enough. Bank transfer is offered only when the account
details exist; card payments require a real provider (docs/PAYMENTS.md).

### D-056 · Coupons: restrictions narrow the discount base, minimum applies to the whole cart

Percentage and fixed discounts apply to eligible lines only (restricted by product or category,
categories including descendants), while "comandă minimă" is checked against the whole cart
subtotal. The per-customer limit counts past uses by account or order email. A free-shipping code
only applies to delivery methods marked eligible.

### D-057 · Checkout requires a verified account

Guests can build a cart and apply codes, but placing an order needs a signed-in customer with a
verified email (order history, confirmations, GDPR requests all hang off the account). The guest
cart and its code are merged on sign-in.

## Phase 10 — Reviews, newsletter, consent, analytics

### D-058 · Uploaded images are always re-encoded

Customer and admin uploads are sniffed by magic bytes, then re-encoded to WebP by sharp. This
removes metadata (camera, GPS), neutralises polyglot files and normalises size. Keys are random and
never derived from file names. Local files are served by a route handler (Next only serves `public/`
files present at build time); serverless deployments must use S3.

### D-059 · Reviews require a shipped purchase and moderation

Only customers with a shipped/delivered order of the product can review; every review is moderated
before publication. `Product.rating/reviewCount` are a cache recomputed from approved reviews in the
moderation transaction. The homepage and product page never show invented testimonials.

### D-060 · Double opt-in without leaking membership

A subscription request always answers the same way; the confirmation email proves ownership and is
the moment consent is recorded. A verified account email subscribing itself needs no second
confirmation. Confirm/unsubscribe links require a click on the page (scanner-safe); mail clients use
the signed one-click POST endpoint.

### D-061 · First-party, consent-gated analytics

No third-party analytics script is loaded. Events go to our own endpoint only after the visitor
accepts analytics cookies, are checked again on the server against the consent cookie, and are
stored with a random id that is not linked to the account. Adding a third-party provider means
registering it in `lib/analytics/client.ts` and loading its script only after consent.

### D-062 · Cookie choice versioned by the cookie policy

The choice cookie carries the cookie-policy version; a new version (or 12 months) shows the banner
again. Every choice is recorded as ANALYTICS/MARKETING consent records (with the account when signed
in) for accountability.

## Phase 11 — Admin

### D-063 · Services take an actor and re-check permissions

Admin services receive `{ id, roles }` and call `assertCan` themselves, even though pages and
actions already call `requirePermission`. A future route (API, script, another action) cannot skip
the check by forgetting it, and the rules are covered by integration tests without HTTP.

### D-064 · Copy is checked for medical claims at write time

Product, taxonomy and (next phase) content validation refuse common Romanian therapeutic wording
(`lib/claims.ts`). It is a guard rail for the content rule in `CONTRIBUTING.md`, not a substitute for editorial review.

### D-065 · Deactivate instead of delete for anything with history

Products that appear in orders or kits, categories with products or children, brands with products
and needs/aromas used by the quiz cannot be deleted; the error says what to do instead. Orders keep
their snapshots regardless.

### D-066 · Charts without a chart library

The dashboard needs a handful of bar/column charts. Small SVG/CSS components (with data tables for
screen readers) avoid a large client bundle and render on the server.

## Phase 12 — Admin, part 2

### D-067 · SEO defaults and email sender come from settings

The site title, title template, default description and social image, and the sender name and
reply-to for customer emails, are site settings rather than constants. The sending address itself
stays in `EMAIL_FROM` (it must match the provider's verified domain).

### D-068 · The quiz preview runs the production engine

`previewQuiz` loads the quiz (including inactive answers) and calls the same
`criteriaFromAnswers` + `recommendProducts` path as `submitQuiz`, without personal signals and
without storing a result, so what the editor sees is what a customer with no history would get.

### D-069 · Answers chosen by customers are never deleted

Saved quiz results reference answers (customers see their past choices). Deleting a used answer or
question is refused; the editor changes the text or weights instead.

### D-070 · Drafts are previewed on the real page

Article drafts open on `/jurnal/[slug]?previzualizare=1` for users with `content:edit`, with a
banner and `noindex`. Everyone else gets a 404, as for any unpublished article.

### D-071 · CSV exports guard against formula injection

Cells starting with `=`, `+`, `-`, `@`, tab or CR are prefixed with an apostrophe, and the file
starts with a UTF-8 BOM so spreadsheet apps show diacritics correctly. The export route checks the
session and permission itself (route handlers do not inherit the admin layout's check).

## Phase 13 — Audit

### D-072 · Nonce-based CSP from the proxy

Every site page already renders dynamically (session, cart and consent cookies), so a per-request
nonce costs nothing extra and allows `script-src 'self' 'nonce-…' 'strict-dynamic'` without
`unsafe-inline` for scripts. Styles keep `'unsafe-inline'`: React style props, Radix and Motion
write style attributes, and style injection is a far smaller risk than script injection. The
policy is a pure, tested function (`lib/security-headers.ts`) shared with `next.config.ts`.

### D-073 · Public page metadata goes through one builder

`pageMetadata()` fills canonical, robots, Open Graph and Twitter with the settings' fallbacks.
Next.js replaces a parent's `openGraph` instead of merging it, so partial per-page objects silently
lost the site name, locale and default image; one builder avoids that class of bug.

### D-074 · Motion through `framer-motion` with LazyMotion

`motion/react` re-exports `framer-motion` but also evaluates `fm.motion` at module level, which
keeps the full component (drag, layout projection) in every bundle. The app imports `m` from
`framer-motion/m` and the rest from `framer-motion` (same library and version, now a direct
dependency) inside `LazyMotion features={domAnimation} strict`.

### D-075 · No data cache yet

Pages are dynamic by design and the catalogue is small; queries are indexed and deduplicated per
request. A cross-request cache (Next 16 Cache Components / `use cache` with tags revalidated by the
admin actions) is the next step if traffic grows — adding it now would add stale-data risk for
little gain.

### D-076 · Busy buttons stay focusable

`Button loading` sets `aria-disabled`/`aria-busy` and ignores clicks instead of `disabled`, because
disabling the focused button sends keyboard focus to `<body>`. Dialogs opened from code restore
focus to the element that was focused when they opened.

## Phase 14 — Final review

### D-077 · FAQ answers come from the settings

Delivery prices, the free-shipping threshold and payment methods in the FAQ are rendered from the
same settings as checkout, so the help page cannot contradict the shop after an admin edit.

### D-078 · Production seeds without demo data

`SEED_DEMO=false` keeps the structural data (roles, taxonomy, quiz, journal categories, default
settings) and skips demo brands, products, routines and articles, so a production database never
needs a manual demo purge.

## Post-launch

### D-079 · Admin View is admin-only, entered from the account

The admin area already checked permissions on every page, action and service, but nothing linked
to it. Admins now get **Panou administrator** in `/cont` and **Înapoi la cont** in the admin shell;
the link is only a shortcut, rendered when the server-side check (`admin:access`) passes. The
`editor` role keeps its key in the database but has no staff rights: every admin permission,
including catalogue and content, belongs to `admin` only, so no other role can call admin actions
directly either.

### D-080 · Product photography keeps the real product pixels

Product photos are generated around the producer's original cut-out, never instead of it. The
image model receives the product in place with a mask and paints only the environment; the
script then composites the original pixels back at the same place, so the label, logo and bottle
cannot drift even when the model repaints the masked area. Every image shares one scale, baseline
and photography direction (`scripts/product-images`), and the product stays inside the crops the
site applies to square images (4:5 cards, 4:3 quick view). Finished images go through the normal
admin upload, so no second image system exists.

### D-081 · Card payments through NETOPIA's hosted page, confirmed only by the IPN

Card payments use NETOPIA Payments API v2 with its hosted card page: the start request carries no
card data, so the shop never handles card numbers or CVVs. The order is created first (stock
reserved, payment `UNPAID`), then a payment attempt is opened with the stored total; every attempt
has its own NETOPIA order id (`<number>_<random>`). The order is marked paid only by a signed IPN
(RSA JWT, issuer, POS audience, SHA-512 of the raw body) whose amount and currency equal the stored
total; the customer's return is only a redirect to the order page. Status changes only move forward
and are idempotent, so a duplicate or late notification cannot undo a payment. The processor's
transaction id is stored on the order (`paymentProvider`, `paymentReference` — the only schema
change). The method is offered only when the `NETOPIA_*` variables are set **and** the admin setting
is on; `NETOPIA_ENV` has no default, and sandbox mode is labelled as a test at checkout and in the
order history.

### D-082 · Newsletter consent stays in the site's database; Brevo mirrors it

The existing double opt-in, consent records and signed unsubscribe links remain the source of truth.
Brevo (EU-based, campaign editor, suppression lists) receives only confirmed subscribers, one list,
and withdrawals (removed from the list and blocklisted). A Brevo-side blocklisting is lifted only
right after a fresh opt-in on the site, never by reconciliation (`pnpm newsletter:sync`). Brevo's
unsubscribes, complaints and hard bounces come back through an authenticated webhook. Sync failures
never affect the visitor; they are logged and repaired by the reconcile script. The admin's own
campaign sender is kept for small text campaigns; designed campaigns go through Brevo (D-084).

### D-083 · Contact form mail is sent from the shop's domain, replied to the visitor

Contact-form notifications go to the address in Admin → Setări → Contact (already editable, so no
new setting), from `EMAIL_FROM_CONTACT` (or `EMAIL_FROM`) on the verified domain, with the visitor's
address as Reply-To. Messages are not stored: email delivery is honest (`isDelivered`) and the form
tells the visitor when sending fails, so a database copy would add personal data without a need.

### D-084 · Designed campaigns are sent by Brevo, once

Designed newsletters are written as HTML for Brevo and sent from the admin through the Brevo API to
the synced list, so Brevo handles unsubscribe links, the online version, suppressions and statistics;
the site's plain sender stays for text campaigns and refuses designed ones. A send is claimed
atomically (DRAFT → SENDING) and the Brevo campaign id is stored as soon as Brevo creates it: a
retry updates and reuses that campaign, and first asks Brevo for its status, so a send whose answer
was lost is recorded as sent instead of going out twice. Success is shown only after Brevo answers
the send with 204. The segment filters do not apply to Brevo sends (the whole list receives them).
The preview is an iframe with the HTML as `srcdoc` and an empty `sandbox` (no scripts, no
navigation); on the campaign pages only, the CSP allows HTTPS images so the email's hosted images
show.

### D-085 · The commerce tables are archived, not dropped

Selling stopped (the owner can no longer sell directly). The 12 commerce tables and their enum types
move to a `legacy_commerce` Postgres schema with `ALTER TABLE … SET SCHEMA`, after a backup logged
in `docs/PROGRESS.md`. Prisma models only `public`, so the app cannot read or write them, while
existing orders stay available as a legal record. Dropping them is a separate, later decision.

### D-086 · Old shop URLs answer 301, payment callbacks 410

The site is live and indexed, so every removed page redirects with `statusCode: 301` (not
`permanent`, which sends 308) to its nearest replacement; `/cum-cumpar` explains where products
are bought now. Payment-provider callbacks answer 410 Gone: a redirect would hide a misconfigured
caller.

### D-087 · Reviews need a confirmed email, not a purchase

Purchases now happen on the doTERRA site, so the site cannot see them. Any signed-in member with a
confirmed email can write one review per product; moderation is unchanged. The "Cumpărare
verificată" badge stays tied to `reviews.orderItemId` until a doTERRA-order check is designed
(PIVOT_PLAN § 4.6).

### D-088 · Prices are the doTERRA price, shown as information (superseded by D-093)

`Product.price` holds the price a visitor sees on the doTERRA site, without markup; compare-at
prices, stock and VAT settings are gone. The product page labels it "Preț pe site-ul doTERRA" and
the terms say the valid price is the one doTERRA shows at order time.

### D-089 · Outbound clicks go through a counting redirect

Buttons link to `/spre-doterra/[slug]?sursa=…`, not straight to doTERRA. The route adds 1 to a
per-product, per-day, per-source counter and redirects with 302 (no cache), so the owner sees which
products and which places on the site send visitors to doTERRA. It stores no personal data and sets
no cookie, so it needs no consent; HEAD, prefetches, bots and bursts from one IP (in-memory limit)
are not counted. The saved link is checked again against the allowed domains at click time, so a
bad value in the database can never turn the site into an open redirect.

### D-090 · A failed link test is information for the admin only

doTERRA may block or slow down server requests, so a "Nefuncțional" result can be wrong. The public
button shows whenever a product has a link; the status only drives the admin list, the filter and
the dashboard. Unclear answers (timeouts, other status codes, redirects outside doTERRA) leave the
status unchanged and ask the admin to check by hand.

### D-091 · The referral disclosure is a site setting

The short and long disclosure texts live in the `affiliate` setting, not in code, so the owner (or
a lawyer) can change the wording without a deploy. Client components that cannot read settings show
a short "Link de recomandare · Ce înseamnă" note that links to `/cum-cumpar#recomandare`.

### D-092 · Products with a doTERRA link come first

The owner wants the products that can actually be bought (those with a referral link) to be as
visible as possible. `linkedFirst` (`services/catalog/product-types.ts`) is a stable partition:
linked products first, the existing order kept inside each group. The catalogue applies it before
every sort and before pagination (so every sort works within each group), `getProductCards`
applies it to every list built from ids, and ranked lists that map cards back by id (quiz results,
recommendations) apply it themselves. Ritual steps are a sequence and the home "esențiale" are
curated by hand, so both keep their order. The home page has its own "Disponibile pe doTERRA"
section right under the hero.

### D-093 · No prices on the site

A price typed into the admin goes stale as soon as doTERRA changes it, and the site must never show
a price different from the real one. There is no official, permitted source for live doTERRA
Romania retail prices (no public API or feed; the Romanian shop is served by the EU market site, in
euro), and scraping doTERRA pages is not acceptable. So the site shows **no price anywhere**: cards,
product pages, quick view, kits, rituals, search, recommendations, quiz results, account pages,
newsletters, emails, meta tags, JSON-LD (no `offers`) and the sitemap. Price filters and price
sorts are gone; old links that still carry them are ignored. Every product has a "Vezi prețul pe
doTERRA" button (new tab, `rel="sponsored nofollow noopener"`, through the D-089 counter); without
a link it reads "Link indisponibil momentan".

The data is kept: `products.price` stays (default 0 for new products, never written or read by the
app) and `quiz_answers.maxPrice` stays (always null). The admin forms no longer have price fields.
The quiz budget question ("buget", answers in lei) became "Cu câte produse vrei să începi?"; its
answers steer the product types (single oils and blends, or kits and diffusers) instead of a price
ceiling, and the engine has no budget penalty any more (migration `20261129120000_no_prices`).
If an official price source ever appears, live prices can come back behind it, never typed by hand.
