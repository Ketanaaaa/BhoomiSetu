# BhoomiSetu — backend + real GIS map + risk flagging

A small Node.js server with a SQLite database and a REST API, backing a
single-page frontend. Runs entirely on Node's built-ins (including the
built-in `node:sqlite`) — the one exception is `nodemailer`, needed only
for sending real verification emails; without it (or without SMTP
configured), that one feature falls back to a demo-mode link instead of
crashing. See "Running it" below.

## What's inside

```
BhoomiSetu/
├── backend/
│   ├── server.js            ← entry point (boot, seed, listen, graceful shutdown)
│   ├── app.js               ← HTTP server: headers → auth → router → static
│   ├── config/              ← env config (index.js) + domain constants (domain.js)
│   ├── routes/              ← URL → handler tables, one file per feature
│   ├── controllers/         ← request handlers (auth, proposal, document, ai, …)
│   ├── services/            ← business logic: risk, similarity, import, notifications,
│   │                           audit, email, reports, scheduler, ai/ (Gemini client)
│   ├── middleware/          ← auth/roles, rate limits, security headers, static, errors
│   ├── validators/          ← input validation (proposal, registration, objection, precedent)
│   ├── auth/                ← sessions, cookies, password hashing
│   ├── database/            ← connection, schema/migrations, seeds/
│   ├── utils/               ← router, http helpers, csv, geo, multipart, file signatures
│   └── uploads/             ← uploaded documents (gitignored)
├── frontend/
│   ├── index.html           ← markup only
│   ├── styles/              ← CSS split by area (layout, dashboard, map, forms, …)
│   ├── config/              ← constants (stages, colours)
│   ├── i18n/                ← en.js / hi.js / pa.js + t() loader
│   ├── services/            ← API client, offline outbox (IndexedDB), demo reset
│   ├── hooks/               ← app state, auth, notifications, offline status
│   ├── components/          ← toast, charts, AI panel, assistant chat, documents, …
│   ├── pages/               ← dashboard, map, calculator, proposals, detail, import, …
│   ├── utils/               ← formatting, HTML escaping, risk text, error reporter
│   ├── app/                 ← router, event wiring, PWA registration, boot (main.js)
│   └── manifest.json, sw.js, icon.svg, images/, videos/
├── tests/                   ← node --test smoke + authorization tests
├── render.yaml, .env.example, package.json
```

How a request flows: `app.js` → `middleware/security-headers` → `middleware/auth`
(`req.user`) → `routes/*.routes.js` (role checks + rate limits) → `controllers/*` →
`services/*` → `database/`. Errors are thrown as `HttpError` and turned into JSON
by `middleware/error-handler.js`.

The frontend uses plain `<script>` tags (no bundler); load order is in `index.html`
and each file's top-level functions are shared globals, as before the split.

## Running it

You need **Node.js 22.5 or newer** (for the built-in `node:sqlite` module).

```bash
cd BhoomiSetu
npm install     # only needed for nodemailer (real verification emails) - see "Google & email setup" below
npm start
```

Then open **http://localhost:3000**. No build step, no external database.
A `bhoomisetu.db` file will appear in `backend/` — that's the persistent
SQLite database. To use a different port: `PORT=4000 npm start`.
`npm install` is optional: without it (or without SMTP configured, see
below) the server still runs fine and email verification falls back to a
"demo mode" link shown directly in the UI instead of an email.

> **If the page looks out of date after an update** (old login screen,
> missing features): this app registers a service worker for offline
> support, which can keep serving a previously cached copy of the page.
> Hard-refresh (Ctrl+Shift+R / Cmd+Shift+R), or open DevTools → Application
> → Service Workers → Unregister, then reload. This should only ever be
> needed once after updating the files on disk.

The National Map and the new-proposal location picker use real
**Leaflet.js + OpenStreetMap tiles**, so they need internet access to load
map imagery. Google sign-in and real email sending also need internet
access to reach Google's/your SMTP provider's servers. Everything else
(auth, data, API) works fully offline.

## Login

Two roles are seeded by default (check `backend/database/seed.js`
for exact usernames/passwords). District Officers can create proposals and
advance a case to its next stage; the Central Ministry role is read-only —
enforced **server-side**, not just hidden in the UI, so it can't be
bypassed by editing the page's JavaScript.

You can also click **"View public transparency dashboard"** on the login
screen to browse a read-only Dashboard + Map with no login at all — this
represents the "Citizens: public accountability" stakeholder from the
project's problem statement.

Visitors can also click **"Create an account"** on the login screen to
self-register a real, persistent account (stored in `bhoomisetu.db`,
scrypt-hashed password, same as the seeded accounts) with name, email,
phone, username, and password. Self-registered accounts get a new
`citizen` role, which is read-only — the same permission level as the
Central Ministry account — enforced server-side, so signing up can never
grant proposal-creation/advance rights. New accounts must verify their
email before they can log in (see below); Google sign-in accounts are
auto-verified since Google already verified the address.

### Signing in with Google

The **login screen's** "Continue with Google" only signs in to an
**existing** account — it never creates one. If the Google account's email
matches an existing locally-registered account, they're linked into one
account automatically (log in with either method afterward). If no
account matches, the person is sent to the register screen with a clear
"you don't have an account yet" message instead of silently creating one.

The **register screen's** "Continue with Google" is the only Google flow
allowed to create an account — a brand-new Google sign-in there creates a
`citizen`-role account, same as filling in the sign-up form by hand.

This needs a Google Cloud OAuth client, which is free but takes a few
minutes to set up:

1. Go to [console.cloud.google.com](https://console.cloud.google.com/) → create a project (or pick an existing one).
2. **APIs & Services → OAuth consent screen** → choose "External", fill in the required fields (app name, your email), and add your own Google account as a test user if the app is in "Testing" mode.
3. **APIs & Services → Credentials → Create Credentials → OAuth client ID** → application type **Web application**.
4. Under **Authorized redirect URIs**, add exactly: `http://localhost:3000/api/auth/google/callback` (change the host/port if you're not running locally on 3000).
5. Copy the generated **Client ID** and **Client Secret**.
6. Set them as environment variables before starting the server:
   ```bash
   export GOOGLE_CLIENT_ID="your-client-id.apps.googleusercontent.com"
   export GOOGLE_CLIENT_SECRET="your-client-secret"
   npm start
   ```
   (On Windows PowerShell: `$env:GOOGLE_CLIENT_ID="..."`, etc.)

Without these two variables set, the "Continue with Google" button shows
a clear "Google sign-in is not configured" message instead of crashing —
every other login method still works normally.

### Real verification emails (optional)

Without any SMTP configuration, `POST /api/auth/register` still works —
the verification link is just returned directly in the response and shown
on-screen in the app (clearly labelled "demo mode"), so the whole
register → verify → log in flow is testable with zero email
infrastructure. To send real emails instead:

1. Run `npm install` once (this is the one dependency in the project — `nodemailer` — everything else is Node's built-ins).
2. Get SMTP credentials. The easiest for testing is a **Gmail App Password**: turn on 2-Step Verification on a Google account, then create an "App password" at [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords). (A transactional-email provider like SendGrid, Mailgun, etc. also works — use their SMTP credentials instead.)
3. Set these environment variables before starting the server:
   ```bash
   export SMTP_HOST="smtp.gmail.com"
   export SMTP_PORT="465"
   export SMTP_USER="you@gmail.com"
   export SMTP_PASS="your-16-character-app-password"
   npm start
   ```

If `nodemailer` isn't installed, or any of `SMTP_HOST`/`SMTP_USER`/`SMTP_PASS`
is missing, the server automatically falls back to demo mode rather than
crashing.

> **Note on this sandbox:** these two integrations (Google OAuth token
> exchange, SMTP email sending) both need outbound internet access to reach
> Google's/your provider's servers, which the environment this was built in
> doesn't have. The code follows the standard OAuth 2.0 authorization-code
> flow and uses `nodemailer` (a well-tested library) rather than hand-rolled
> SMTP, but you should do one full live test of both — a real Google
> sign-in and a real emailed link — after adding your credentials, since
> neither could be exercised end-to-end here.

## Data: real land-acquisition projects, not fictional demo data

The seeded proposals are 20 real, publicly reported land-acquisition
projects across 6 states (Uttar Pradesh, Maharashtra, Tamil Nadu,
Karnataka, Rajasthan, Gujarat) — a multi-state sample, not a claim of
exhaustive national coverage. Project names, districts, total project
hectares, and key dates/percentages/costs are as publicly reported;
per-project compensation (₹ Cr) and family counts are reasonable estimates
derived from those public figures unless marked "exact" below.

| Project | State / District | Source figure used |
|---|---|---|
| Ganga Expressway (Meerut & Prayagraj packages) | UP — Meerut, Prayagraj | 6,556 ha total project, 100% acquired by Apr 2024, Phase 1 opened Apr 2026 (UPEIDA) |
| Gorakhpur Link Expressway | UP — Gorakhpur | 91.35 km, opened 20 Jun 2025 (UPEIDA / Wikipedia) |
| Aligarh–Palwal Link Expressway | UP — Aligarh | 228 ha across 43 villages, 100 ha (44%) acquired as of Feb 2025 |
| Khalilabad–Bahraich Rail Line Doubling | UP — Gonda | 130 ha, ~108 ha (83%) acquired, notified as a Special Railway Project (Railway Ministry, Lok Sabha reply) |
| Noida International Airport — Phase 1 | UP — Gautam Buddha Nagar | ~1,239 ha, 3,003 families rehabilitated (exact, reported figure) |
| Noida International Airport — Phase 2 & 3 | UP — Gautam Buddha Nagar | 1,857.77 ha, ~15,000 farmers notified, ₹869.11 Cr compensation determined (exact, reported figures); Section 19 notification issued Oct 2025 with a statutory objection window — a good live case for the Objections feature |
| UP Defence Industrial Corridor (Jhansi, Aligarh, Agra nodes) | UP — Jhansi, Aligarh, Agra | Per-node hectares and acquisition % from UPEIDA/Statesman reporting |
| Saryu Nahar Pariyojana | UP — Gorakhpur (1 of 9 benefiting districts) | Inaugurated Dec 2021, ₹9,802 Cr project cost, 14.04 lakh ha irrigation potential across 9 districts — the "area acquired" figure shown is an estimate for the canal right-of-way, since the public figures describe irrigation command area, not acquisition footprint |
| Samruddhi Mahamarg (Nagpur, Thane, Jalna sections) | Maharashtra | 20,000 ha required project-wide, 100% acquired by 2019, ₹5,285.94 Cr disbursed; Nagpur's 187.49 ha and Thane's ₹597.83 Cr are exact per-district figures reported by MSRDC — Thane's hectare figure and Jalna's numbers are estimated from the project-wide rate, since Jalna was specifically named as a protest district (Parbhani/Jalna/Nanded farmer opposition), reflected here as a stalled, at-risk case |
| Chennai–Salem Expressway — Tiruvannamalai Package | Tamil Nadu — Tiruvannamalai | 712 ha private + 125 ha government land in Tiruvannamalai district (exact), ₹9,681–10,000 Cr project cost, ~853 families project-wide; notifications were quashed by Madras HC in 2019 and reinstated by the Supreme Court in Dec 2020 — genuinely one of India's most contested LARR cases, reflected here as still at District/State Review and heavily at-risk |
| Pavagada Solar Park | Karnataka — Tumkur | 12,700 acres (~5,140 ha), one of the world's largest solar parks; built mostly on a land-lease/aggregation model (KSPDCL), not classic LARR land acquisition — noted here for completeness |
| Bhadla Solar Park | Rajasthan — Jodhpur (Phalodi) | ~5,600 ha across phases (1,800 + 2,470 + 1,330 ha, RRECL/Adani/Shaurya Urja), largely government/wasteland allocation |
| Khavda Renewable Energy Park | Gujarat — Kutch | 72,600 ha (726 km²), under construction to 2029, ₹1.5 lakh Cr project (Adani Green) — India's largest renewable energy park by land area (Wikipedia) |
| Charanka Solar Park | Gujarat — Patan | 2,000 ha, commissioned 2012 |

One entry, **"[Illustrative] PPP Logistics Park — Lucknow IMLC Node,"** is
explicitly fictional — kept only so the PPP consent-gating feature (Section
2(2), LARR Act) has a live case to demonstrate, since none of the real
projects above are classic PPP/private-company LARR acquisitions (the
renewable-energy parks are largely government land-lease/allocation
models, not acquisition from private landowners under the Act). It's
labelled `[Illustrative]` in its title for exactly this reason — don't
cite it as real.

Adding more states or refreshing these figures means editing `SEED_RAW`
in `server.js` — the schema doesn't assume any particular state, so any
state's data drops in the same way.

## What's implemented

| Feature | Status |
|---|---|
| Server-side sessions (HttpOnly cookies) + scrypt-hashed passwords | Done |
| Role enforced server-side on every write (district vs. ministry) | Done |
| Audit log — every create/advance/reset recorded with who + when | Done |
| File uploads for survey/compensation documents (PDF/PNG/JPG, 10MB cap, authenticated download) | Done |
| **At-risk case flagging** — rule-based: a case is flagged if it's sat in its current stage longer than that stage's threshold (30/45/60/30/60 days). Surfaces as a dashboard alert banner + KPI, a badge in the proposals table, a note on the case detail page, and a red ring around its map marker | Done |
| **Real GIS map** — Leaflet.js + OpenStreetMap tiles, both on the National Map and the new-proposal location picker (previously a hand-rolled div projection, not an actual map library) | Done |
| **Public read-only view** — no-login Dashboard + Map | Done |
| **Self-service account creation** — Create Account / Sign Up with name, email, phone, username, password; real SQLite-backed accounts with a read-only `citizen` role, gated behind email verification | Done |
| **Google sign-in with account linking** — "Continue with Google" on login/register; a Google login and a local account with the same email are automatically merged into one account (see "Signing in with Google" above); needs your own Google OAuth credentials (README setup steps) | Done |
| **Login/register rate limiting** — a sliding-window limiter (10 login / 5 registration attempts per 15 minutes, per IP) returns `429` with a `Retry-After` header once exceeded, to slow down credential-stuffing and spam-registration attempts | Done |
| **Government-style landing page** — a full-bleed hero (util bar + sticky nav + background image) wraps the login/register screens, with public "National Map" and "Compensation Calculator" links so a visitor can browse before ever logging in | Done |
| **In-app notifications** — a sidebar bell (with unread badge, polled every 45s) that alerts District Officers when a case crosses its at-risk threshold, and alerts the Central Ministry desk when a proposal is created, advances stage, or gets a new document | Done |
| **Executive Summary / MIS report** — a Reports screen with national + state/purpose/stage-wise breakdowns, a Print/Save-as-PDF button, and a filtered CSV export of the proposals table | Done |
| **Document version control** — re-uploading a file with the same name keeps the old copy as a numbered, still-downloadable version instead of overwriting it; "Version history" on the case detail page shows the full chain | Done |
| **Predicted delay risk** — a rule-based, explainable 0-100 score (stage overrun + case scale + project-category friction) with the exact reasons shown, not a black-box model; surfaced on the Dashboard, Proposals table, and case detail page | Done |
| **Compensation Calculator** — a standalone, public-accessible estimator implementing the actual LARR Act 2013 formula (market value × Second Schedule multiplier + assets, doubled for 100% solatium under Section 30(2)); a district officer can apply the estimate directly into a New Proposal | Done |
| **Multilingual UI** — English / हिन्दी / ਪੰਜਾਬੀ, switchable from the login screen or sidebar. Covers navigation, forms, stage/purpose names, dashboard, proposals table, reports, notifications, audit log, and CSV export (see below) | Done |
| **Offline field-data capture (PWA)** — installable app shell (service worker + manifest) that caches the last-synced proposal list for offline viewing. Submitting a New Proposal, or uploading documents from a case's detail page, with no connection queues everything (proposal data *and* document files) in IndexedDB and syncs automatically once back online | Done |
| **Multilingual notifications, audit log & CSV export** — the sidebar notification feed, the Audit Log, and the downloadable CSV/MIS export all re-render in the selected language (English/Hindi/Punjabi) via structured `{action, params}` data instead of a fixed English string, with an English fallback for any entry with no translation | Done |
| **LARR compliance: SIA status & consent gating** — every case now tracks its acquisition type (Government / PPP / Private Company), Social Impact Assessment status, and landowner consent %. A PPP or private-company case is *actually blocked* from advancing past District/State Review until it meets the statutory consent threshold (70% / 80%, LARR Act Section 2(2)) — enforced server-side, not just a UI hint | Done |
| **Public objections** — any affected person can file an objection against a proposal with no login required (LARR Act Section 15), which notifies the District Officer; District/Ministry can mark objections Reviewed/Resolved with a response, all shown on the case's detail page | Done |
| **Precedent library** — a searchable, tag-based library of past dispute situations and how they were resolved (seeded with 7 realistic LARR scenarios); District/Ministry can add new ones. A case's detail page automatically surfaces related precedents by matching its purpose and objection text against precedent tags — simple keyword overlap, not a trained model, so every match is explainable | Done |

## API reference

| Method | Path | Auth | Body | Description |
|---|---|---|---|---|
| POST | `/api/auth/register` | — | `{name, email, phone, username, password, confirmPassword}` | Create a real, persistent account (role `citizen`, read-only); sends/returns a verification link. Rate-limited: 5/15min per IP (`429` past that) |
| GET | `/api/auth/verify` | — | `?token=` | Click-through link from the verification email; redirects to `/?verified=1\|0` |
| POST | `/api/auth/resend-verification` | — | `{identifier}` | Re-issue a verification link for username or email |
| GET | `/api/auth/google` | — | `?intent=login\|register` | Redirects to Google's OAuth consent screen. `login` (default) only signs in to an existing account; `register` creates one if needed |
| GET | `/api/auth/google/callback` | — | `?code=&state=` | Google redirects here; links/creates the account and starts a session |
| POST | `/api/auth/login` | — | `{username, password}` | Log in, sets session cookie (blocked with 403 if email isn't verified yet). Rate-limited: 10/15min per IP (`429` past that) |
| POST | `/api/auth/logout` | session | — | Clear session |
| GET | `/api/auth/me` | session | — | Current user |
| GET | `/api/proposals` | public | — | List all proposals, each enriched with `days_in_stage`, `at_risk`, `risk_threshold_days` |
| GET | `/api/proposals/:id` | public | — | Get one proposal |
| GET | `/api/alerts` | public | — | At-risk proposals only, plus a count |
| POST | `/api/proposals` | session | `{title, purpose, state, district, area, families, comp, lat, lng, parcelId?, surveyNumber?, tehsil?, clientRef?}` | Create a proposal (starts at stage 0). `purpose` must be one of the six known categories. The server sets `data_source='officer'`. `clientRef` (8-80 chars) is an idempotency key: replaying it returns the existing proposal (`200`) instead of creating a duplicate |
| POST | `/api/proposals/:id/documents` | District only | `multipart/form-data` field `documents` | Upload PDF/PNG/JPG, up to 10MB each |
| POST | `/api/proposals/:id/advance` | session, `district` role | — | Move to next stage (403 if not district, 400 if already at Possession) |
| GET | `/api/audit` | officers (not citizens) | — | Full audit history |
| GET | `/api/proposals/:id/documents`, `/api/documents/:id/download` | District / Ministry | — | List / download uploaded documents (citizens and the import admin get `403`) |
| GET | `/api/proposals/:id/objections` | session | — | Objections. Name and contact are returned only to District / Ministry; other roles get `"Resident (name withheld)"` and an empty contact |
| GET | `/api/notifications` | session | — | Current user's notifications (own + role-broadcast). `?unread=1` for unread only |
| POST | `/api/notifications/:id/read` | session | — | Mark one notification read |
| POST | `/api/notifications/read-all` | session | — | Mark all visible notifications read |
| GET | `/api/reports/summary` | session | — | National + state/purpose/stage-wise MIS aggregates |
| GET | `/api/proposals/export` | public | — | CSV export of proposals; accepts `state`, `purpose`, `stage` filters |
| PATCH | `/api/proposals/:id/compliance` | District only | `{acquisitionType, consentPercentage, siaStatus}` | Update LARR compliance fields |
| GET | `/api/proposals/:id/objections` | session | — | List objections filed against a case |
| POST | `/api/proposals/:id/objections` | public | `{name, contact, message}` | File an objection (LARR Act Section 15) |
| PATCH | `/api/objections/:id` | District/Ministry | `{status, response}` | Mark an objection Reviewed/Resolved |
| GET | `/api/precedents` | session | — | Search the precedent library; `?search=` filters |
| POST | `/api/precedents` | District/Ministry | `{title, tags, situation, resolution}` | Add a precedent |
| GET | `/api/proposals/:id/precedents` | session | — | Related precedents (tag/keyword match) |
| GET | `/api/proposals/:id/similar` | District/Ministry | — | Rule-based duplicate / nearby proposal detection (within 5 km, or same district + similar title) |
| GET | `/api/proposals/:id/ai-assessments` | District/Ministry | — | AI assessment history (summary rows) plus `configured` flag |
| POST | `/api/proposals/:id/ai-assessment` | District only | — | Run a new AI assessment. `201` on success; `503` if AI isn't configured, `502` if the provider failed (the failure is still stored as an auditable `failed` row); `409` if one is already running for that proposal |
| GET | `/api/ai-assessments/:id` | District/Ministry | — | One assessment with its findings, completeness checks, and analysis sections |
| PATCH | `/api/ai-findings/:id` | District only | `{action: accept\|dismiss\|resolve\|reopen, comment}` | Officer review of one finding. `dismiss` requires a comment. Logged to the audit trail |
| POST | `/api/proposals/:id/assistant` | District/Ministry | `{question, history?}` | BhoomiSetu Assistant: answers from this proposal's stored data only. Max 800-char question, 20 questions / 10 min / user (`429`), `503` not configured, `502` provider failure |
| GET | `/api/ai/overview` | District/Ministry | — | Dashboard roll-up: how many proposals still have open/accepted CRITICAL or HIGH findings in their latest completed assessment |
| POST | `/api/admin/import` | admin only | `{format: csv\|geojson, content, sourceNote?, dryRun?}` | Government data import. **`dryRun` defaults to true** (preview); a write needs `dryRun:false`. See "Government data import" |
| GET | `/api/config` | public | — | Non-sensitive flags for the UI (`demoResetEnabled`, `aiConfigured`, `production`) |
| GET | `/api/health` | public | — | Liveness probe (checks the database); used as the Render health check |
| POST | `/api/reset` | District or admin | — | Wipe and re-seed demo data. **Disabled (403) when `NODE_ENV=production`** unless `ALLOW_DEMO_RESET=true` |

All responses are JSON. Validation errors return `400` with an
`{"error": "..."}` body; the frontend surfaces these as toast messages.

## AI Proposal Auditor (Gemini, advisory only)

District and Ministry officers see an **AI Proposal Intelligence** panel on each proposal's detail page. A District Officer can run an assessment; Gemini checks the proposal data, its current uploaded documents (PDF/PNG/JPG, sent natively, up to 6 files / ~18 MB per run), the filed objections, and rule-based similar-proposal candidates, and returns structured findings.

**Principles (enforced in code, not just the prompt)**
- Advisory only. The AI never approves, rejects, advances a stage, or changes compliance data. Every finding is reviewed by an officer (Accept / Mark resolved / Dismiss / Reopen); dismissing requires a written reason. Each review action is written to the audit log.
- The model's JSON is validated server-side (`validateAssessmentShape` in `backend/services/ai/ai.service.js`) before anything is stored or shown; malformed output fails closed.
- AI failure never blocks the workflow. A timeout, rate limit, bad response, or missing key produces a clear message and a stored `failed` row, and everything else keeps working.
- Privacy: only an allowlist of proposal fields and objection *message text* is sent. Passwords, session tokens, and objector contact details are never sent. Citizens cannot see AI output.
- One run per proposal at a time (second request gets `409`), to avoid duplicate rows and wasted quota.
- AI-generated text is displayed in English even when the UI language is Hindi or Punjabi; the surrounding UI labels are translated.

**Setup**
```
AI_PROVIDER=gemini
GEMINI_API_KEY=...        # from Google AI Studio; never commit it
GEMINI_MODEL=gemini-1.5-flash   # any model your key can use
AI_TIMEOUT_MS=30000
```
Without a key the panel stays visible and the Run button is disabled with an explanation. See `.env.example`.

**Verification status.** The endpoints, validation, review flow, audit logging, and UI were tested against a mocked Gemini response (including 429, invalid JSON, invalid enum, and slow-response/concurrency cases). A real Gemini call has not been run from the development sandbox (no internet), so do one live assessment with your own key before demoing.

## BhoomiSetu Assistant (chat)

A chat panel on each proposal page (District and Ministry users). It answers questions about **that one proposal** using only data loaded from the database: the proposal's fields, objections (message text only), similar-proposal candidates, the latest completed AI assessment with the officer's review status, and the *names* of uploaded documents (not their contents). The system prompt tells the model to say so when the answer isn't in the data, to treat everything in the context as data rather than instructions, and never to approve, reject, or decide anything. Conversation history lives in the browser tab only. Every question is audit-logged. Replies are rendered as plain text. It needs the same `GEMINI_API_KEY` as the auditor; without one the endpoint returns `503`.

## Land records and data source labels

Proposals carry optional `parcel_id`, `survey_number` and `tehsil`, and a `data_source`:

| `data_source` | Meaning |
|---|---|
| `demo` | Seeded illustrative data (all pre-existing rows) |
| `officer` | Typed in by a District Officer in this app. **Not verified against any land-records system** |
| `govt_import` | Loaded through the admin import from a dataset an administrator supplied |

The detail page shows the label and an explanation, and a banner on the Dashboard and Map warns whenever demo records are loaded. This prototype does **not** integrate with Bhulekh, state land-record portals or any cadastral service; parcel IDs and coordinates are only as accurate as what was entered or imported.

## Government data import (admin)

Set `ADMIN_USERNAME` and `ADMIN_PASSWORD` (12+ characters) in the environment. On first start an `admin` account is created (there is **no** default admin; an existing account with that username is never modified). The admin sees a **Data Import** screen: choose a CSV or GeoJSON file, add a source note, **Preview** (nothing is written), then **Import valid rows**.

- CSV columns: `title, purpose, state, district, area, lat, lng` required; `families, comp, parcel_id, survey_number, tehsil, acquisition_type` optional. GeoJSON: Point features, or Polygon/MultiPolygon (the position becomes the mean of the outer ring's vertices and is flagged as approximate); the same field names go in `properties`.
- Each row is validated like a normally created proposal (purpose whitelist, coordinate ranges, lengths). Invalid rows are listed with the reason and skipped, never silently corrected.
- Existing proposals are never overwritten: a row whose `parcel_id` already exists in the same state and district, or repeats inside the file, is skipped as a duplicate.
- Limits: 2,000 rows and about 900 KB per import. Valid rows are inserted in one transaction and the import is written to the audit log.

## Offline capture and sync

New proposals and document uploads made offline are queued in IndexedDB and synced when the connection returns. Each queued proposal carries an idempotency key, so a request whose response was lost can't create a duplicate. A record the server permanently rejects (a 4xx other than 401/408/429) is **parked** under **Sync issues** (click the sync badge) with the server's reason and Retry / Discard buttons, so one bad record can't block the ones behind it. Network errors, 5xx, 401 (session expired: log in again) and 429 are treated as transient and retried. Queued document uploads carry an `X-Client-Ref` idempotency header too, so a lost response can't create a duplicate version. The queue lives in the browser, so each record is tagged with the user who created it and is only shown to, and synced under the session of, that same user (on a shared device, the next person to log in never sees or sends someone else's queued work; it resumes when the owner logs back in).

## Deploying (Render)

`render.yaml` is an example Blueprint. It was written without access to Render and has **not been deployed or validated**, so check it against Render's current docs.

1. **Persistent storage is mandatory.** The database (`bhoomisetu.db`) and `uploads/` are plain files. On Render's default filesystem they are erased on every deploy and restart. Attach a Disk (paid instance types only), mount it, and set `DATA_DIR` to the mount path (e.g. `/var/data`). With `NODE_ENV=production` and no `DATA_DIR`, the server logs a warning at startup. SQLite is single-writer, so run exactly one instance.
2. Set `NODE_ENV=production` (Secure cookies; demo reset disabled), `APP_BASE_URL` to the public https URL, and a Node version of 22.5 or newer.
3. `TRUST_PROXY_HOPS` is the number of proxies in front of the app (default 1 in production, 0 locally). The login rate limiter keys on the client IP counted from the right of `X-Forwarded-For`, so a forged header can't dodge it. If the hop count is too low, many users share one limit bucket; too high, and an attacker can pick their own. Confirm it against your actual setup after deploying.
4. Health check path: `/api/health`. The server handles `SIGTERM` by finishing in-flight requests and closing the database.
5. Change the seeded demo passwords (or remove the demo accounts) before any real use, and set `GEMINI_MODEL` to a model your key can currently use.

## Configuration reference

| Variable | Purpose |
|---|---|
| `PORT`, `NODE_ENV`, `APP_BASE_URL` | Core server settings |
| `DATA_DIR` | Folder for the database and uploads (persistent disk) |
| `TRUST_PROXY_HOPS` | Proxies in front of the app (rate-limit IP detection) |
| `ALLOW_DEMO_RESET` | `true`/`false`; default on locally, off in production |
| `GEMINI_API_KEY`, `GEMINI_MODEL`, `AI_PROVIDER`, `AI_TIMEOUT_MS` | AI auditor and assistant |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | Creates the import admin on first start |
| `GOOGLE_*`, `SMTP_*` | Optional Google sign-in and verification email |

## Security hardening

All responses carry CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options`, `Referrer-Policy`, and `Permissions-Policy`; `/api/*` responses are `Cache-Control: no-store`; cookies get the `Secure` flag when `NODE_ENV=production`. Uploaded files are checked against their magic bytes, not just the declared MIME type. Known limitation: the CSP still needs `'unsafe-inline'` for scripts because the frontend is a single inline script. Every database-sourced string the frontend renders (titles, states, districts, purposes, objections, AI output, chat replies, import errors) is HTML-escaped; the activity log and the AI endpoints are officer-only, and `/api/reset` needs a District Officer or admin. Unexpected server errors return a generic message plus a short error id (details go to the server log only). Static files are served with ETag revalidation, gzip, and HTTP Range support (needed for the hero video on iOS Safari).

## Fixed in this pass

- **`POST /api/proposals` (create) had no role check** — any logged-in user,
  including the read-only Ministry account, could create a new proposal.
  It now requires the `district` role, same as `/advance`. The "+ New
  Proposal" button is also now hidden client-side for non-district accounts
  (defense in depth — the real enforcement is server-side).
- **Login now trims whitespace** from the username/password before checking
  them, so a stray space or newline picked up from copy-pasting credentials
  no longer causes a false "Invalid username or password."
- **Startup now logs which accounts exist.** On first run you'll see
  `Seeded 2 demo accounts: district_officer, ministry_viewer`. On later runs
  against an existing `bhoomisetu.db`, you'll see a note that the users
  table already had accounts and wasn't reseeded — if login ever fails
  against the documented demo credentials, this is almost always why: an
  old `bhoomisetu.db` from an earlier version is still on disk with
  different seeded accounts. Delete `bhoomisetu.db` and restart to fix it.

- **`POST /api/reset` had no auth check** — any visitor, logged in or not,
  could wipe the entire database. It now requires login like every other
  write endpoint, and the action is recorded in the audit log.
- **Seed data used fixed calendar dates**, so the "at risk" flagging
  (added in this pass) would drift meaningless further from reality every
  month. Seeds are now defined as "days ago" and resolved relative to the
  current date at insert time, so the demo always shows a believable mix
  of on-track and at-risk cases.
- Removed a stale duplicate `server.js`/`index.html` pair that lived
  outside this folder (an older build with no auth at all) to avoid any
  confusion about which version is canonical.

## Notes for a production version

This is intentionally minimal so it runs anywhere Node runs. Taking it
further for a real deployment would mean:

- **PostgreSQL + PostGIS** instead of SQLite for concurrent writes and
  real spatial queries at national scale.
- A **data-adapter layer** to normalize each state's existing cadastral
  record format into one common schema, since state land records aren't
  uniformly structured today.
- Replacing the rule-based at-risk flag with a **trained model** once
  real historical case-duration data exists to learn from.
- Encryption at rest and field-level access control for compensation and
  family data, beyond the current hashed-password/session-cookie model.
