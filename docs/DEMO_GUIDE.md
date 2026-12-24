# Teacher demonstration guide (Hinglish)

## Pehle local test, phir deploy

1. ZIP extract karo. VS Code → File → Open Folder → BhoomiSetu (jahan package.json ho).
2. Terminal → New Terminal. Run: node -v. Node 22.12+ ya 24 LTS chahiye; purana Node ho toh upgrade karo.
3. Run npm.cmd ci. PowerShell execution policy issue se bachne ke liye npm.cmd use kar rahe hain.
4. Run Copy-Item .env.example .env (agar .env pehle se hai toh overwrite mat karo).
5. .env mein DATA_DIR=data aur OTP_DEV_CONSOLE=true rakho for local-only demo.
6. Run npm.cmd test; expected all tests pass. Run npm.cmd start; browser localhost:3000 kholo.
7. Real email OTP ke liye README ke Resend ya SMTP steps follow karo. Console OTP is a test only.
8. Private credentials/configuration are never committed.

## Demo order (10–15 minutes)

Use district_officer / ChangeMe123! locally. For Render, use the password you set specifically for this account.

1. Login page: English → Hindi toggle; login and register two screens, public transparency link.
2. Dashboard: 20 seeded illustrative cases, KPIs, six-stage pipeline, recent activity, risk alert.
3. Map: click any case marker. View details; use zoom. Map tiles need Internet, text fallback and manual coordinate inputs exist.
4. Calculator: try 1 hectare, 50 lakh/hectare, rural multiplier 1.5, 0 assets. Estimate 150 lakh (1.5 crore). Apply amount to New Proposal.
5. New Proposal: enter an illustrative project title, purpose, state, district, area, family count, and location. Submit; inspect timeline.
6. Compliance: open illustrative PPP case p12 (Lucknow logistics park) from proposals. At 55% consent, next stage is blocked. Set example consent to 75% and social impact assessment status to Completed, save, then advance. Explain rule-based gating, not legal clearance.
7. Documents: upload a harmless dummy PDF. Upload another version with the same filename; view version history and download. Never use real confidential data.
8. Objection: as public visitor, select a map case, file a fictional objection; as an officer, review it.
9. Precedent library: browse seed examples in Hindi/English, search tags, and add a sample resolution.
10. AI assessment and assistant: with a working Gemini key, run and discuss findings; show human review actions. Without a key, show clearly labeled unavailable state. Do not claim AI results when not configured.
11. Log out. Open a second account (ministry_viewer). Display reports, CSV / print, notifications, audit history, and read/oversight role restrictions. Ministry cannot advance or create proposals, but can review objections and add precedents.
12. Optional admin account: preview and import sample CSV below. Confirm preview does not change records. Explain identifiers and scope of imported data.
13. Create a citizen account using actual email OTP (or clearly say local console test). Verify login and restricted permissions. Public map and calculator work without sign-in.

## Roles to show

District officer + Ministry are the essential two for most features. Admin is a third role for data import. A citizen signup or public visitor shows the citizen-facing experience. Use separate/incognito browser sessions for switching roles without logging out.

For sample import, use test data (do not present it as verified official data).
```csv
title,purpose,state,district,area,lat,lng,parcel_id,families,comp
Teacher demo sample,Highway,Haryana,Faridabad,1.5,28.40,77.30,DEMO-TEACHER-01,12,1.2
```

## Safe Git workflow after local verification

- Existing ZIP files are backups; keep them. If the local repo has real data or .env, back it up outside the repo.
- Open the existing GitHub clone (do not overwrite its .git folder).
- git status
- git checkout -b bhoomisetu-v1.2
- Copy the new version's contents into the repository root (excluding .env, data, node_modules, local DB and uploads). Remove superseded legacy root server.js, ai-service.js and public/ ONLY after confirming the modular directories replace them.
- git status
- git add .
- git diff --cached --stat
- git commit -m "Improve BhoomiSetu OTP, Hindi localization and workflow reliability"
- git push -u origin bhoomisetu-v1.2
- Inspect GitHub pull request. Keep main untouched until test/demo is satisfactory.
- Set Render Environment variables on the existing service, confirm build/start commands and persistence. Merge PR to main only when ready, then watch Render logs and open /api/health.
- Test real production OTP and existing logins right after deploy. If the service uses a free plan, be aware that persistent registrations and uploaded documents will not survive every restart/deploy.
