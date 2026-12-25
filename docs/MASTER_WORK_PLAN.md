# Veya — Master Work & Cleanup Plan

Consolidated, code-verified master task list synthesized from:
- Today's full codebase audit and architecture/UI reviews
- All repository documentation: `README.md`, `backend/README.md`, `docs/PLAN.md`, `docs/WORKLOG.md`, `docs/CURAAI_BLUEPRINT.md`, `docs/CURAAI_IMPLEMENTATION.md`, `docs/FUTURE_WORK.md`, `docs/FRONTEND_UI_GUIDE.md`, and `frontend/AGENTS.md`

> **How to use this file:** Every item below is sorted by **effort/difficulty** and **technical area** (`Light & Easy`, `Backend`, `Frontend`, `High Usage of AI`, `Extreme / Deep Architecture`). Unverified or redundant ideas were filtered out.

---

## 1. Light & Easy Wins (Minutes to ~2 Hours Each)

Do these first—highest credibility and cleanup gain for the least effort.

### Code Formatting, Linting & Tooling
- [ ] **Format compressed `cura/` files with Prettier:** Format `staff-pages.tsx`, `request-pages.tsx`, `analytics.tsx`, `patient-pages.tsx`, `auth-pages.tsx`, `clinic-service.ts`, `clinic.routes.ts`, `auth.ts`, and `store.ts` (currently single-line blocks; `oxlint` warns `staff-pages.tsx` and `request-pages.tsx` look minified).
- [ ] **Fix the 46 `oxlint` React warnings:** Fix ref-access-during-render in `usePcmStreaming.ts`, `useSessionSocket.ts`, `usePcmConversion.ts`, `useRawAudioCapture.ts`, `useMicrophone.ts`, and `setState`-in-effect / missing dependency warnings in `booking.tsx`, `patient-pages.tsx`, `staff-pages.tsx`, `provider.tsx`.
- [ ] **Add a root `npm test` command:** Wire one unified test command running backend + frontend offline checks (instead of 12+ separate script invocations).

### Light Backend Fixes
- [ ] **Return token directly from `ClinicAuth.ensure()` (`backend/src/services/clinic/auth.ts`):** Return `{ actor, sessionId }` instead of parsing `Set-Cookie` back out via `responseToken(res)` inside `startChallenge()`.
- [ ] **Early return on empty cookie (`auth.ts`):** Add `if (!token) return null;` in `ClinicAuth.resolve()` before hashing `""` and querying MongoDB.
- [ ] **Replace `try/catch` filtering (`clinic-service.ts`):** Replace `try { this.requestAccess(...) } catch` in `requests()` with a simple boolean `canAccessRequest()` helper.
- [ ] **Move `CuraAI Clinic` → `Veya Clinic` rename out of `GET /api/clinic/config` (`clinic-service.ts`):** Stop running a DB migration inside a `GET` endpoint.
- [ ] **Harden IP rate limiter & proxy config (`app.ts`, `clinic.routes.ts`):** Enable Express `trust proxy` for cloud deployments and stop wiping the entire `attempts` Map when `size > 5000`.

### Light Frontend Fixes & Missing Pages
- [ ] **Add missing `not-found.tsx`, `error.tsx`, and global offline banner:** Custom 404 (`"Yeh page nahi mila"`), Client Component `error.tsx` displaying a static/`NEXT_PUBLIC_CLINIC_PHONE` reception number, and offline alert pairing `navigator.onLine === false` with `BackendStatusProvider` (`unavailable`).
- [ ] **Add voice-failure fallback banner on `/book`:** When arriving via `/book?from=voice_error`, show *"Awaaz kaam nahi kar rahi — yahan type karein."*
- [ ] **Delete `request-dictation.ts`:** Remove Chrome's separate Web Speech API dictation on `/help` so all voice input uses one Gemini Live pipeline and privacy promise.
- [ ] **Add print CSS (`@media print`), `.ics` calendar download, and WhatsApp share (`wa.me`)** on `/my/appointments/[id]` and the booking receipt card.
- [ ] **Add OTP clarity on `/my`:** State *"Verified via email OTP"* clearly on the patient profile summary.

### Light Docs & Seed Demo
- [ ] **Rewrite `README.md` (~150 lines) for Veya:** Lead with what Veya is, routes, env vars, 5-minute demo steps, honest local/demo status, and 5–8 architecture decisions. Move CallSathi checkpoint history to `docs/WORKLOG.md`.
- [ ] **Update `backend/README.md` & sync/archive `PROJECT_GUIDE.html`:** Point `backend/README.md` to Veya and regenerate or archive the 264 KB `PROJECT_GUIDE.html` after dead code removal so docs match reality.
- [ ] **Add `npm run seed` script:** Populate 3 doctors, sample patients, appointments across a week, requests, and workflow events so `/staff` and `/staff/analytics` never look empty during demos.

---

## 2. Backend Engineering Tasks

### Medium Difficulty
- [ ] **Move MongoDB index creation out of auth hot paths (`auth.ts`):** Create TTL indexes on `sessions` and `challenges` once at DB initialization rather than inside `saveSession()` and `saveChallenge()`.
- [ ] **Stop writing on `GET` in `patientHistory()` (`clinic-service.ts`):** Read the store **once** instead of 3 separate times (`recordView` + `appointments` + `requests`), and stop calling `mutateLedger()` on a `GET` view (log views append-only once split into collections).
- [ ] **Require cancellation/no-show reason & track repeat no-shows (`clinic-service.ts`):** Store an optional/required reason on staff cancel/no-show actions in `changeAppointment()`, and surface prior no-show count when booking.
- [ ] **Persist ephemeral voice ticket state (`conversation.ts`):** Save voice support intake (`this.request`) in the store alongside `BookingDraft` instead of holding it solely in WebSocket memory (prevents losing ticket progress on reconnect).
- [ ] **Doctor blocked-time / leave support (`clinic-service.ts`, `defaults.ts`):** Allow blocking partial-day breaks or doctor-specific leave without changing clinic-wide holidays, while validating against existing bookings.
- [ ] **Privacy-safe voice funnel & timing telemetry (`clinic-service.ts`, `voice-bridge.ts`):** Current `events` only track `voice_started`, `booking_reviewed`, `booking_confirmed`, `manual_switch`, `voice_failed`, `ai_handoff`, `no_availability`. Add non-transcript step milestones (`slot_selected`, state-drop step, duration ms) so `/staff/analytics` can compute **Voice Drop-off Funnel** and **time-to-book p50/p95**.
- [ ] **Expand RBAC regression coverage (`test-extended.ts`):** Assert `manager` appointment concern redaction (`appointmentView` strips `concern`/`bodyAreas` for `manager` just like `reception`) alongside existing clinical request tests.

---

## 3. Frontend Engineering Tasks

### Medium Difficulty
- [ ] **Fix `booking.tsx` form patching & unnecessary `/slots` refetches:**
  - Remove `draft?.version` from the `/slots` `useEffect` dependency array.
  - Debounce `patientAge` edits instead of firing a sequential `PATCH` + `clinic.sync` per digit, and allow clearing age (`''`).
- [ ] **Consolidate 3 copy-pasted browser audio managers (~1,950 lines):** Extract one shared `BrowserAudioCapture` module (`getUserMedia`, `DOMException` error mapping, `AudioContext`, silent `GainNode(0)` teardown) used by `microphone.ts`, `raw-audio-worklet.ts`, and `pcm-conversion.ts`.
- [ ] **Idempotent mutation UX (`booking.tsx`, `patient-pages.tsx`, `staff-pages.tsx`):** Disable mutating buttons while in flight, reuse stable idempotency keys per attempt, and show specific outcome toasts.
- [ ] **Doctor directory deep-links (`/doctors`, `/doctors/[doctorId]`):** Display real next-available slot badges (`"Today · 4:30 PM"`) and deep-link straight to `/assistant?doctorId=...&slot=...` or `/book`.

### Staff Dashboard Upgrades (Light-Mode Clinical Pattern)
- [ ] **`/staff` Today Command Center (`staff-pages.tsx`):** Split today's view into **Arriving Next 60 min**, **Waiting (Checked-in)**, and **Later Today** + 4 KPI cards + one-tap **`Mark arrived`** button (keep `No-show` confirmed since it is terminal) + visible *"Clinical intake restricted to assigned doctor"* privacy badge.
- [ ] **`/staff/appointments` Calendar & List Polish (`staff-pages.tsx`):** Add live IST "now" indicator line, shaded non-working/break hours, click-empty-slot to open `/staff/appointments/new` prefilled, and CSV export on the `list` view.
- [ ] **`/staff/clinical` 2-Pane Doctor Workspace (`request-pages.tsx`):** Master-detail split showing waiting queue on the left and selected patient's approved intake, body-area tags, prior visits with that doctor, and `Start Consultation` / `Complete Visit` on the right.
- [ ] **`/staff/analytics` Chart Upgrade (`analytics.tsx`):** Upgrade raw CSS bars to official **`shadcn/ui` Charts (`Recharts v3`, React 19 + Tailwind v4 native)**, add **Voice vs Typed vs Walk-in**, **time-to-book p50/p95**, and a **Voice Drop-off Funnel** (once backend milestone telemetry above is added), plus a plain-language summary sentence above each chart.
- [ ] **Printable Desk QR Poster (`/staff/settings`):** Add a printable A4 reception poster tab generating QR codes for `/` and `/assistant`.

---

## 4. High Usage of AI Tasks (Gemini Live, Voice UX, Evals & Safety)

### AI Cleanup & Safety Hardening
- [ ] **Delete dead V1 & V2 clinic assistant engines:** Frontend only calls `conversational` mode (`conversation.ts` + `/assistant/conversation-turn`). Migrate any unique tests into `test-conversation.ts`, then delete:
  - `backend/src/services/clinic/assistant.ts` and `POST /api/clinic/assistant/turn`
  - `backend/src/services/clinic/guided-booking.ts` and `POST /api/clinic/assistant/guided-turn`
  - Unused non-conversational and `guided` (`VEYA_REPLY` / `read_clinic_reply`) branches in `backend/src/services/clinic/voice-bridge.ts`
  - *Keep:* One clean deterministic date/slot helper for the offline typed fallback.
- [ ] **Disallow bare `"haan"` for spoken confirmation (`conversation.ts`):** Require an explicit confirmation phrase (*"yes, confirm"* / *"haan, confirm karo"*) or on-screen tap—never commit on bare `"haan"`, `"okay"`, `"haan... ruko"`, or `"haan nahi"`.
- [ ] **Add idle-silence cap & token usage logging (`voice-bridge.ts`):** Keep the 10-minute max duration timer (`600000 ms`), add a 60–90s idle-silence timeout to prevent runaway token bills, and log audio input/output tokens per session to measure real cost per call.
- [ ] **Fix privacy wording & billing tier guardrail:** Update UI copy to *"Hum aapki awaaz save nahi karte · Live voice via Google Gemini"* and verify paid-tier Gemini API billing before handling any real patient audio.

### Voice UX & AI Capabilities
- [ ] **Upgrade Voice Studio (`/assistant` — `booking-assistant.tsx`, `use-clinic-voice.ts`, `pcm-playback.ts`, `conversation.css`):**
  - Add inline **`confirming` state** (`Item` + Approve/Edit from `shadcn` AI Elements—no Vercel AI SDK) with full safety rules: bind token to `draft.version`, disable barge-in during readback, render server strings only, move keyboard focus to Approve (`role="dialog"` + `aria-live="polite"`), and time out after ~30s silence back to `listening` & re-read.
  - Expose **playback amplitude/bands** from `pcm-playback.ts` (`AnalyserNode`) alongside mic levels in `use-clinic-voice.ts` using **mutable refs** (never 60fps React `setState`), and guard the `<canvas>` `requestAnimationFrame` loop with Motion's `useReducedMotion()`.
  - Add inline **`error/reconnect`** typed continuation right inside `/assistant`, instant **`listening` snap** on `audio.interrupted` barge-in, `"Filled by Veya"` highlight flash via `motion/react`, clickable slot pills in chat, `thinking` sweep, in-memory last-TTS PCM buffer for **`"Repeat"`** (zero `localStorage` transcript storage), and a visible `Hinglish | English` toggle.
- [ ] **Add voice cancellation & rescheduling (`conversation.ts`):** Expose `cancel_appointment` and `reschedule_appointment` tools behind verified identity and explicit confirmation.

### AI Evaluation & Physical Hardware QA (Remaining from `WORKLOG.md` & `CURAAI_IMPLEMENTATION.md`)
- [ ] **Build 20–30 live Gemini Live behavior evals:** Test real model behavior (not mocks) for Hinglish consistency (anti-flip on English questions), multi-turn slot/doctor corrections (*"kal 3 baje"* → *"nahi, 4 baje"*), off-topic/medical advice refusal, emergency `112` pause, Hindi numeral handling (*"gyarah baje"*), and time-to-first-audio latency budgets.
- [ ] **Sustained physical-microphone & speaker-bleed QA:** Verify physical mic capture, echo/cough immediately after readback ends, and tune the `AudioWorklet` 8-buffer pool (`audio-capture-processor.js`)—fixing the buffer-overrun issue observed in `WORKLOG.md` during a longer browser mic run.

---

## 5. Extreme / Deep Architecture & Production Readiness

- [ ] **Replace single-document 8 MiB `ClinicLedger` (`backend/src/services/clinic/store.ts`):**
  - Split the monolithic ledger document into dedicated MongoDB collections (`clinic_config`, `patients`, `appointments`, `drafts`, `requests`, `operation_receipts`, `audit_events`).
  - Use **MongoDB transactions + 15-minute slot-lock buckets (`doctorId + slotBucketStart`)** for **both fresh booking and rescheduling** so concurrent 30-min consultations and 15-min follow-ups cannot overlap under snapshot isolation while cancelled slots remain re-bookable (plus an explicit concurrent-reschedule conflict test).
  - Add TTL expiration indexes on `drafts`, `operation_receipts`, and `audit_events`.
  - Consolidate `mongo-client.ts` and `store.ts` onto **one shared `MongoClient`**.
- [ ] **Fix broken `test:curaai`, migrate off 62 KB custom CDP script, and add CI (`frontend/src/scripts/`):**
  - Note from `WORKLOG.md`: `test:curaai` failed with `Chrome did not respond to Runtime.evaluate`.
  - Consolidate ad-hoc `.ts`/`.mjs` scripts into **Vitest** (unit/API) + **Playwright** (E2E browser tests replacing `test-browser-integration.mjs` & `test-curaai-browser.mjs`), and add GitHub Actions CI (`typecheck`, `lint`, `build`, automated tests).
- [ ] **30-minute audio memory soak test:** Stream synthetic PCM continuously for 30 minutes and assert Node `heapUsed`/RSS and the `AudioWorklet` buffer pool plateau with zero leak or overrun.
- [ ] **Resolve CallSathi vs. Veya repository split:** Either archive/remove unauthenticated CallSathi legacy routes (`/api/calls`, `/api/settings`, `/ws/session`, `/dev/voice`, `/calls`, `/settings`, reference `.wav` files) to a separate repo/branch, or gate `/dev/voice` strictly behind `NODE_ENV === 'development'` / staff auth.
- [ ] **Production Auth, Delivery & Deployment Hardening (from `CURAAI_IMPLEMENTATION.md`):**
  - Wire `CURAAI_VERIFY_DELIVERY_URL` to a real email/SMS OTP provider and test delivery failures.
  - Add a CLI script to generate `CURAAI_STAFF_ACCOUNTS` `scryptSync` credentials safely.
  - Add a startup fail-safe preventing `demoAuth` (`CuraDemo!2026`) if deployed without explicit `NODE_ENV=production` / same-site HTTPS config.

---

## 6. Remaining Items from Older `.md` Files — Keep vs. Archive

| Source Document | Item | Status / Decision |
|---|---|---|
| `docs/PLAN.md` | **V4.1** Voice consistency & adversarial caller evals | **KEEP (Adapted for Veya)** — folded into Section 4 AI evals. |
| `docs/PLAN.md` | **V5 / V6** Jio call forwarding, Exotel Voicebot, Android companion app, multi-tenant CallSathi | **ARCHIVE / SEPARATE** — belongs to CallSathi telephony, not Veya clinic web app. |
| `docs/CURAAI_IMPLEMENTATION.md` | Bounded 8 MiB pilot storage, real OTP delivery, staff provisioning, same-site HTTPS, physical-mic QA | **KEEP** — included in Sections 4 & 5. |
| `docs/CURAAI_BLUEPRINT.md` | Later scope (multi-branch, waitlist, reminders, payments, document attachments) | **DEFER** — do not build until single-clinic pilot & Phase 1–5 engineering tasks above are done. |
| `docs/WORKLOG.md` | Unresolved `test:curaai` CDP timeout, `oxlint` warnings, `AudioWorklet` long-run buffer overrun, local MongoDB C: disk-space workaround (`27018`) | **KEEP** — included in Sections 1, 4 & 5. |

---

## 7. Explicit Delete / Do-Not-Build Checklist

- ❌ **Delete dead V1/V2 AI code:** `assistant.ts`, `guided-booking.ts`, unused `voice-bridge.ts` branches, `/assistant/turn`, `/assistant/guided-turn`, and `request-dictation.ts`.
- ❌ **Do NOT install:** LiveKit (`@livekit/components-react`), GSAP (`ScrambleTextPlugin`), Tremor (`@tremor/react`), `shadcn.io` Pro blocks, `assistant-ui`, `cult-ui`, `magicui`, `21st.dev`, `reui`, `Aceternity`, `8bitcn`, or 3D/WebGL pages.
- ❌ **Do NOT build now:** Empty speculative `outbox` tables without notification workers, enterprise dual-read migration scripts for demo data, unauthenticated public `/confirm/[token]` pages, AI symptom checkers, prescriptions/EMR, payments, video calls, or multi-tenant billing.
