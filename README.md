# BhoomiSetu v1.2 — Student prototype

Land-acquisition workflow, public transparency, geospatial case tracking, compensation estimation, officer review, and reporting. This is a student demonstration associated with SIH26016, not an official government system. Seed records are illustrative, and the calculator/AI are advisory. Do not use real confidential documents or personal data in a public demonstration.

## Start locally (Windows / VS Code)

Use Node.js **22.12 or newer in the 22.x LTS line** (or Node 24 LTS). Open the extracted project folder containing package.json, then in the VS Code PowerShell terminal:

```powershell
node -v
npm.cmd ci
Copy-Item .env.example .env
npm.cmd test
npm.cmd start
```

Open **http://localhost:3000**. Stop the server with Ctrl+C. The browser must use the server URL, not the VS Code Live Server extension or a file:// URL. npm start loads .env automatically. Keep .env out of Git. You do not need to install SQLite separately.

For isolated local testing set DATA_DIR=data in .env. The folder is ignored by Git; removing it deletes local data, so do not delete it casually.

## Local demo accounts

| Username | Local default password | Role |
|---|---|---|
| district_officer | ChangeMe123! | Create case, advance workflow, compliance, documents, objections, AI assessment |
| ministry_viewer | ChangeMe123! | Oversight, reports, audit, notifications, document viewing, objection and precedent review |
| Set ADMIN_USERNAME | Set ADMIN_PASSWORD (12+ chars) | CSV/GeoJSON data import preview and execution |

Local default passwords **only** work in development. On a public deployment configure distinct 12+ character DEMO_DISTRICT_PASSWORD and DEMO_MINISTRY_PASSWORD; old known default passwords are rotated automatically. Keep these credentials private. Changing either variable rotates the matching seeded account password and invalidates its sessions on restart. ADMIN credentials create an admin on first startup; changing ADMIN_PASSWORD later does not reset an existing admin account.

Create a citizen using the registration form and OTP. Citizen registration never gives officer/admin rights. Anonymous visitors can see the dashboard, map, calculator and file objections via a map case; they cannot view documents, audit or private objection details.

## Email OTP registration

1. Fill registration form → request six-digit code.
2. Submit code before ten-minute expiry. The backend creates the account only after success.
3. Sign in with username/password. Codes are single-use, attempts capped at five per challenge, resends require 60 seconds, and auth endpoints have IP-based rate limits.
4. Legacy unverified users must register again. Already verified users stay intact. Google OAuth uses Google's verified identity; it does not require a redundant email OTP.

### Local-only test with no email account

Set OTP_DEV_CONSOLE=true in .env (NODE_ENV=development). The code will appear in the VS Code server terminal, **never in the API response**. It is not a real email. In production this flag is ignored and the server will refuse registration if email is not configured.

### Real email on Render Free or paid plans

Use the Resend HTTPS API; it does not need outbound SMTP ports.

- Create a Resend account at https://resend.com, authorize a sender/domain and generate a Sending access API key.
- Set RESEND_API_KEY and EMAIL_FROM (e.g. BhoomiSetu <otp@your-verified-domain.example>).
- The service's test sender may only send to your own verified account email. To accept arbitrary users' email addresses, use a properly verified sending domain/authorized sender with the provider.
- With no email credentials, signup shows a helpful error instead of a fake verification link.
- Confirm actual delivery (check inbox/spam/provider logs). Never put an API key in source or screenshots.

Alternative for local development or a paid Render service: SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and SMTP_FROM. Gmail app passwords can be used if your Google account permits them (use the app password, not your normal password). Render Free blocks SMTP ports 465/587; port 25 is blocked for all services. See https://render.com/docs/outbound-connections .

## Render deployment (existing service)

The supplied render.yaml is an optional blueprint for a paid persistent-disk service. **Do not create a new Blueprint or service if you already have the onrender.com URL.** In the existing Web Service dashboard:

| Setting | Value |
|---|---|
| Root Directory | repository root (blank if code is at root) |
| Build Command | npm ci |
| Start Command | npm start |
| Health Check Path | /api/health |
| Node version | 22.12.0 or newer supported Node 22 LTS |
| NODE_ENV | production |
| APP_BASE_URL | https://bhoomisetu-w4uv.onrender.com |
| ALLOW_DEMO_RESET | false |
| DEMO_DISTRICT_PASSWORD | your private 12+ character password |
| DEMO_MINISTRY_PASSWORD | a different private 12+ character password |
| RESEND_API_KEY | your secret sending key |
| EMAIL_FROM | approved sender identity |

Optional Google OAuth: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI=https://bhoomisetu-w4uv.onrender.com/api/auth/google/callback. Add the exact URI to the Google Cloud Web OAuth client authorized redirect URIs. Keep the local redirect URI too for local testing.

Optional AI: GEMINI_API_KEY and GEMINI_MODEL (a current model available to your key); model generation and delivery require outbound access. AI remains advisory, and all manual workflow remains available without it. Choose Hindi then run an assessment to get Hindi prose; previous assessments retain their saved language.

Optional admin: ADMIN_USERNAME and ADMIN_PASSWORD (12+ chars). Import only fictional or public, authorized datasets.

**Database persistence:** On free Render instances, local SQLite and uploads may disappear on deploy, restart, or spin-down. On an existing paid instance with a persistent disk, set DATA_DIR to its mount path (e.g. /var/data) and keep the same value when deploying. Back up before switching versions or mount paths. Do not set DATA_DIR=/var/data on a free plan expecting persistence.

Deploy from a separate Git branch first. Existing Render auto-deploy typically tracks main; do not merge into main until local testing is complete. See docs/DEMO_GUIDE.md for step-by-step demo.

## API / architecture

- backend/: built-in Node HTTP, SQLite, modular routes/controllers/services/validators; nodemailer SMTP support, HTTPS Resend integration.
- frontend/: no-build HTML/CSS/JS, pinned locally bundled Leaflet 1.9.4 (BSD license in vendor folder); OSM map tiles require internet. Hindi and English delivery, existing Punjabi baseline retained.
- tests/: API, auth/OTP, domain behavior, DOM smoke integration (jsdom dev dependency). npm test runs all. Browser layout, OSM network, real email delivery, Google OAuth and live Gemini must be independently verified using real credentials/internet.
- Registration API: POST /api/auth/register returns a challenge, POST /api/auth/verify accepts {challenge,code}, POST /api/auth/resend-verification accepts {challenge}. No state-changing GET verification links.
- GET /api/health checks SQLite; GET /api/config reports non-secret flags.
- New proposals use an idempotency key to prevent retry duplicates. Documents have version history.
- Uploaded data, arbitrary user input and filenames remain as entered, not machine-translated. Hindi UI includes fixed sample proposals, sample precedent records, structured notifications, error labels and UI controls. CSV preserves raw record values for accuracy; Hindi headers/enum labels and UTF-8 BOM aid Excel display. File chooser labels and OSM tile labels can follow the browser/provider's language.

## Additional background
docs/PROJECT_BACKGROUND_LEGACY.md preserves the original project's architecture, feature history, and context. **Its deployment, authentication and setup instructions are superseded by this README.**
