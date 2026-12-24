# QA report — v1.2

Base: supplied modular ZIP compared with legacy GitHub ZIP. Existing backend route organization and original design/assets retained. No live deployment performed.

Automated suite: 14 tests (API, role enforcement, OTP, validation, idempotency, document versions, import, AI unavailable path, and jsdom integration). Run npm test locally to repeat.

Actual headless Chromium smoke: Hindi login and registration UI, six-digit local console OTP entry, citizen verification, district sign-in, dashboard, map, calculator, list, audit, reports, precedent library, create proposal with fractional area/compensation and manual coordinates, detail and English toggle. 20 Leaflet circle markers; click opened map detail; no page errors. Screenshots inspected for login/OTP, dashboard, detail. External requests deliberately blocked for this local QA, so actual basemap tile delivery was not exercised.

Pending live checks: real email delivery with provider credentials, Google OAuth, Gemini output, production Render environment and persistent storage, actual OSM tile load, multi-device behavior, fully offline IndexedDB sync after device/browser restart. Existing Punjabi localization is retained; Hindi is the focus of new translations. Arbitrary user text, file names, external map labels and historic AI results remain in original language.

No live website, GitHub repo or user database was changed. Original uploads are untouched.
