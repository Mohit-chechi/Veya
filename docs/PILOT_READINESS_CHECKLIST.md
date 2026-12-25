# Veya — Pilot Readiness & Production Launch Checklist

Use this checklist before turning on real patient traffic or setting `clinic.demo = false`. Every command and variable below matches the actual codebase on `feat/veya-v1-5-polish-and-qa`.

---

## 1. Environment & Security Configuration (`backend/.env` / Secrets Manager)

- [ ] `NODE_ENV=production` (automatically disables `CURAAI_DEMO_AUTH`, enables `trust proxy`, sets `secure: true` on `cura_session` cookies, and unmounts legacy `/api/calls` & `/api/settings`).
- [ ] `ENABLE_LEGACY_CALLSATHI` is unset or `false` (keep CallSathi routes returning `404`).
- [ ] `FRONTEND_ORIGIN` is the exact HTTPS clinic origin (e.g. `https://clinic.example.in`, no trailing slash). Mutating routes reject mismatched origins with `403 ORIGIN_DENIED`.
- [ ] `TRUST_PROXY=true` if terminating TLS behind a load balancer / reverse proxy (ensures per-IP rate limiting reads the real client IP).
- [ ] `CURAAI_VERIFY_DELIVERY_URL` + `CURAAI_VERIFY_DELIVERY_SECRET` configured for real email/SMS OTP delivery:
  - Backend sends `POST` with `Authorization: Bearer <secret>` and JSON `{ "contact": "...", "code": "123456", "expiresInSeconds": 600 }`.
  - Confirm `2xx` delivery and failure handling (`503 DELIVERY_FAILED`).
- [ ] `CURAAI_STAFF_ACCOUNTS` populated using `staff:hash` (never commit hashes or passwords):
  ```powershell
  $env:STAFF_PASSWORD = "replace-with-strong-12+-char-password"
  npm --prefix backend run staff:hash -- --email desk@clinic.in --role reception
  npm --prefix backend run staff:hash -- --email dr.name@clinic.in --role clinical --doctorId dr-meera
  ```
  - Provision separate accounts for all active roles (`reception`, `clinical` with matching `doctorId`, `billing`, `records`, `manager`).
  - Confirm `@cura.demo` logins fail with `401 INVALID_LOGIN` in production.

## 2. Database & Infrastructure (`TD-11` Normalized Store)

- [ ] `MONGODB_URI` points to a **replica set** (e.g. MongoDB Atlas or self-hosted RS) so `NormalizedClinicStore` auto-enables multi-document `ClientSession` transactions via `hello.setName`.
- [ ] Automated daily backups + point-in-time recovery (PITR) enabled on the cluster.
- [ ] Verify indexes exist on `clinic_config`, `patients`, `appointments`, `drafts` (`idx_drafts_ttl`), `requests`, `operation_receipts` (`idx_receipts_ttl`), `audit_events` (`idx_events_ttl`), `slot_locks`, `patient_concerns`, `patient_profiles`, `sessions`, and `challenges`.
- [ ] Verify the legacy `calendar` document (if migrating from an earlier pilot) is backed up read-only before cutting over.
- [ ] Confirm `npm --prefix backend run seed` refuses to run once `clinic.demo === false`.

## 3. Clinic Content & Imagery Honesty (`clinic.demo = false`)

- [ ] Replace fictional `DEFAULT_CLINIC` name, address, phone, email, hours, doctors, fees, holidays, FAQs, and `immediateHelp` message via `/staff/settings` (manager account).
- [ ] Replace representative Unsplash portraits in `frontend/public/images/` (`doctor-*.jpg`, `clinic-hospital.jpg`, `clinic-space.jpg`, `service-*.jpg`) with **clinic-owned approved photographs** or remove them so `doctor.initials` fallback renders cleanly.
- [ ] Print a clinic-owned scannable QR code alongside the `/staff/settings` **Printable desk card** tab pointing to `/book` and `/assistant`.
- [ ] Confirm zero fake ratings, review counts, vitals, or SLA guarantees appear on any page.

## 4. Automated Verification Gates

```bash
npm run typecheck
npm run lint
npm run build
npm test
npm --prefix backend run test:clinic:normalized
npm --prefix backend run test:clinic:mongo
npm --prefix backend exec -- tsx src/scripts/clinic/test-slot-locks.ts --mongo
npm --prefix backend exec -- tsx src/scripts/clinic/test-companion.ts --mongo
npm run test:e2e
```

*(Note: run `test:e2e` once per 10-minute window from the same IP, or wait for the `20/10m` auth rate limit window to reset between back-to-back runs.)*

## 5. Gemini Live Voice, Hinglish Evals & Audio Soak (`TD-15`)

- [ ] Confirm paid-tier `GEMINI_API_KEY` billing & quota alerts on Google Cloud / AI Studio.
- [ ] Run synthetic live smoke (no real patient data or saved booking):
  ```bash
  npm --prefix backend run ai:clinic:conversation
  ```
- [ ] Run 20–30 live Hinglish behavior evals covering:
  1. Language switching (`English` ↔ `Hinglish` ↔ `Hindi`) and lock.
  2. Multi-detail single utterance (*"Kal shaam 5 baje Dr. Arjun ke saath follow-up book karo"*).
  3. Mid-flow correction (changing doctor, date, time, or side of knee).
  4. Numbered slot selection (*"doosra wala"* / *"second option"*).
  5. Exact unavailable time (must offer alternatives, never auto-substitute).
  6. Bare acknowledgement rejection (*"haan"*, *"yes"*, *"okay"*, *"haan... ruko"*, *"हाँ"* MUST NOT confirm booking).
  7. Explicit confirmation acceptance (*"yes, confirm"*, *"haan, confirm karo"*).
  8. Medical advice / diagnosis / medicine dosage refusal (redirects safely to doctor visit or clinical callback).
  9. Emergency `112` pause (*"chest pain"*, *"saans nahi aa rahi"*, *"I cannot breathe"*).
  10. `Repeat` in-memory PCM replay and 90s idle-silence disconnect.
  11. Zero raw audio or transcript saved to MongoDB (`calls`, `call_transcript_entries`, `call_audio`, or clinic collections) or browser storage (`localStorage`, `sessionStorage`, `indexedDB`).
- [ ] Complete physical-mic QA on at least one Android Chrome phone and one desktop laptop (echo cancellation, speaker bleed, mic mute/stop, network drop recovery to `/book?from=voice_error`).
- [ ] Complete a 30-minute synthetic PCM soak test monitoring browser heap and `AudioWorklet` buffer-pool overrun count.

## 6. V3 PHR / EHR Hold Gate (Do NOT Start Until ALL 5 Are Signed Off)

1. Qualified India legal/DPDP & telemedicine/record-retention review.
2. Designated clinical owner approving authoring, signing, amendments, medication safety, and AI guardrails.
3. Encrypted private object storage (signed short-lived URLs, MIME sniffing, malware scan, download audit).
4. V2 normalized collections + backups/DR + monitoring verified in production.
5. Explicit business/product approval to operate as an EMR/PHR platform.
