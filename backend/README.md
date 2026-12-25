# Veya — Backend Service

Single-clinic appointment booking, post-visit support, V2 patient health companion, and Gemini Live voice bridge (Express 4 + TypeScript + MongoDB).

For overall architecture, setup, and CI commands, see the root [README.md](../README.md) and [VEYA_BUILD_SPEC.md](../VEYA_BUILD_SPEC.md).

## Key Environment Variables (`backend/.env`)

- `NODE_ENV`, `PORT` (`4003` in local dev), `FRONTEND_ORIGIN` (`http://localhost:5173`), `LOG_LEVEL`
- `MONGODB_URI`, `MONGODB_DB_NAME` — primary cluster URI & legacy CallSathi DB name
- `CURAAI_MONGODB_URI`, `CURAAI_DB_NAME` — clinic DB override (defaults to `${MONGODB_DB_NAME}_curaai` on the **same shared `MongoClient`**)
- `CURAAI_DEMO_AUTH` — disabled automatically when `NODE_ENV=production` or non-local HTTPS `FRONTEND_ORIGIN`
- `CURAAI_VERIFY_DELIVERY_URL`, `CURAAI_VERIFY_DELIVERY_SECRET` — production HTTPS OTP webhook (`POST` with `Authorization: Bearer <secret>` and JSON `{ contact, code, expiresInSeconds: 600 }`)
- `CURAAI_STAFF_ACCOUNTS` — JSON array of `{ email, salt, passwordHash, role, doctorId? }` (`scryptSync` hex, 64 bytes)
- `GEMINI_API_KEY`, `GEMINI_LIVE_MODEL`, `GEMINI_VOICE` — Gemini Live API credentials
- `ENABLE_LEGACY_CALLSATHI` — set `true` only if you explicitly need `/api/calls` or `/api/settings` mounted in production
- `TRUST_PROXY` — set `true` behind a reverse proxy in non-production environments

## Generating Production Staff Accounts (`TD-15`)

```powershell
$env:STAFF_PASSWORD = "replace-with-strong-12+-char-password"
npm --prefix backend run staff:hash -- --email desk@clinic.in --role reception
npm --prefix backend run staff:hash -- --email dr.meera@clinic.in --role clinical --doctorId dr-meera
```

Paste the returned JSON objects into the `CURAAI_STAFF_ACCOUNTS` array in your deployment secrets manager (never commit real hashes or passwords).

## Clinic & Database Verification Scripts

```bash
npm --prefix backend run typecheck
npm --prefix backend run build
npm --prefix backend run test:clinic
npm --prefix backend run test:clinic:http
npm --prefix backend run test:clinic:voice
npm --prefix backend run test:clinic:conversation
npm --prefix backend run test:clinic:extended
npm --prefix backend run test:clinic:security
npm --prefix backend run test:slot-locks
npm --prefix backend run test:clinic:companion
npm --prefix backend run test:clinic:normalized   # requires local MongoDB
npm --prefix backend run test:clinic:mongo        # requires local MongoDB
npm --prefix backend run seed                     # refuses if clinic.demo === false
```
