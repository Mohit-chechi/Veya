# Veya — Verified Future Work & Cleanup Plan

This roadmap consolidates only **code-verified** action items from the architecture audit, leftover work from earlier project docs (`PLAN.md`, `CURAAI_IMPLEMENTATION.md`), and a critical review of external AI suggestions.

> **Why some external suggestions were removed:** Several recommendations assumed features were missing because `README.md` still describes the legacy CallSathi prototype rather than Veya. Every item below has been checked directly against the codebase.

---

## 1. Decision Matrix: What Was Kept, Skipped, or Deleted

### Already Implemented in Code (Removed from "To Build")
- **Playback drain ceiling (`whenDrained`):** Already enforces `maxWaitMs = 6000` in `frontend/src/services/pcm-playback.ts` and `frontend/src/hooks/useVoiceConversation.ts`.
- **Diagnostics moved off main UI:** Already relocated to `/dev/voice` (`frontend/src/app/dev/voice/page.tsx`) and hidden from Veya navigation.
- **Veya auth & role scoping:** Patient OTP sessions, `scryptSync` staff auth, `httpOnly` cookies, WebSocket `/ws/clinic` auth check, and `/my` patient scoping already exist in `backend/src/services/clinic/auth.ts`, `voice-bridge.ts`, and `clinic-service.ts`.
- **Today / Front Desk view (`/staff`):** `StaffToday` already exists in `frontend/src/components/cura/staff-pages.tsx`.
- **Doctor's Day view (`/staff/clinical`):** `DoctorDay` already exists in `frontend/src/components/cura/request-pages.tsx`.
- **Appointment status lifecycle & source column:** `confirmed -> arrived -> in_consultation -> completed / cancelled / no_show` and `source` (`manual_web`, `ai_web`, `reception`, `walk_in`) already exist.
- **Analytics metrics:** No-show rate with denominator, source breakdown, weekday/hour demand heatmap, assistant outcome events, and drill-down records already exist in `frontend/src/components/cura/analytics.tsx`.
- **Voice-first home CTA, 3-state UI, confirmation card, & `/help` timeline:** Already built in `veya-home.tsx`, `booking-assistant.tsx`, `booking.tsx`, and `request-pages.tsx`.
- **Barge-in gate during readback:** `frontend/src/components/cura/use-clinic-voice.ts` already drops outbound mic audio frames while `speech.reviewToken` is active, and `voice-bridge.ts` only arms confirmation after `speech.done && speech.audio`.

### Rejected / Unnecessary Suggestions (Do Not Do)
- **Showing full AI transcripts in staff appointment views:** Contradicts Veya's core privacy rule (*no raw audio or full transcript retention*). Keep transcripts off by default.
- **Keeping `VEYA_REPLY` / `read_clinic_reply` tool flow:** Contradicts removing dead V2 assistant code—the active UI already uses `conversational` mode (`conversation.ts`), not `guided` mode (`guided-booking.ts`).
- **Padding final 20 ms PCM chunks to 640 B / removing 96 kHz / removing `--save` 10 MiB cap:** Working, tested code with zero maintenance cost; changing it adds risk for negligible gain.
- **Deriving rate-limit numbers (30 / 100) in comments:** `README.md` already documents `2.0x` headroom for 50 fps audio. Fixing `trust proxy` and the Map wipe is what actually matters.

---

## 2. Phase 1 — Quick Wins, Formatting & Real Bugs (1–2 Days)

### Formatting, Linting & Tooling
- [ ] **Format compressed `cura/` files with Prettier:** `staff-pages.tsx`, `request-pages.tsx`, `analytics.tsx`, `patient-pages.tsx`, `auth-pages.tsx`, `clinic-service.ts`, `clinic.routes.ts`, `auth.ts`, and `store.ts` contain long single-line blocks (`oxlint` warns `staff-pages.tsx` and `request-pages.tsx` look minified).
- [ ] **Fix all 46 `oxlint` warnings:** Fix ref-access-during-render in `usePcmStreaming.ts`, `useSessionSocket.ts`, `usePcmConversion.ts`, `useRawAudioCapture.ts`, `useMicrophone.ts`, plus `setState`-in-effect and missing hook dependencies in `booking.tsx`, `patient-pages.tsx`, `staff-pages.tsx`, `provider.tsx`.
- [ ] **Add standard `npm test` scripts:** Expose a single unified test command at root/backend/frontend instead of requiring 12 separate script names.

### Backend Quick Bug Fixes
- [ ] **Return token directly from `ClinicAuth.ensure()` (`backend/src/services/clinic/auth.ts`):** Stop reading `Set-Cookie` back via `responseToken(res)` inside `startChallenge()`.
- [ ] **Short-circuit empty cookies in `ClinicAuth.resolve()` (`auth.ts`):** Add `if (!token) return null;` before hashing `""` and querying MongoDB.
- [ ] **Move `createIndex` out of hot paths (`auth.ts`):** Create TTL indexes on `sessions` and `challenges` once on DB initialization instead of inside `saveSession()` and `saveChallenge()`.
- [ ] **Stop writing on `GET` requests (`clinic-service.ts`):**
  - Remove the `CuraAI Clinic` -> `Veya Clinic` rename migration from `GET /api/clinic/config` (move to a one-time script or startup init).
  - Stop calling `mutateLedger` inside `patientHistory()` (`GET /patients/:id`); read the ledger once instead of 3 times (`recordView` + `appointments` + `requests`) and use an append-only log if view auditing is needed.
- [ ] **Replace `try/catch` filtering (`clinic-service.ts`):** Replace the `try { this.requestAccess(...) } catch` pattern in `requests()` with a boolean `canAccessRequest()` helper.
- [ ] **Harden rate limiting & proxy support (`app.ts`, `clinic.routes.ts`):** Configure Express `trust proxy` when deployed behind a reverse proxy, and fix the in-memory `attempts` Map clearing all IP counters when size > 5,000.

### Frontend Quick Bug Fixes
- [ ] **Fix `booking.tsx` form patches & slot re-fetching:**
  - Remove `draft?.version` from the `/slots` `useEffect` dependency array (slots only depend on `doctorId`, `date`, `visitType`, and manual refresh).
  - Debounce `patientAge` edits instead of firing a sequential `PATCH` + `clinic.sync` on every digit, and allow clearing the age field (`''`).

---

## 3. Phase 2 — Dead Code Removal & Architecture Cleanup

### Delete / Archive Dead & Duplicated Code
- [ ] **Remove unused V1 & V2 clinic assistant engines:** The frontend only uses `conversational` mode (`conversation.ts` + `/assistant/conversation-turn`). Migrate any unique regression cases into `test-conversation.ts`, then delete:
  - `backend/src/services/clinic/assistant.ts` (`CLINIC_TOOLS`, `typedClinicTurn`, `clinicInstruction`) and `POST /api/clinic/assistant/turn`.
  - `backend/src/services/clinic/guided-booking.ts` (`guidedBookingTurn`, `guidedWelcome`) and `POST /api/clinic/assistant/guided-turn`.
  - Unused non-conversational and `guided` branches (`VEYA_REPLY` / `read_clinic_reply`) in `backend/src/services/clinic/voice-bridge.ts`.
  - *Keep:* One clean deterministic date/slot helper for the typed fallback in `conversation.ts`.
- [ ] **Deduplicate the 3 browser audio managers (~1,950 lines):** Extract a shared `BrowserAudioCapture` utility for `getUserMedia`, `DOMException` error mapping, `AudioContext`, and silent `GainNode(0)` teardown used by `microphone.ts`, `raw-audio-worklet.ts`, and `pcm-conversion.ts`.
- [ ] **Delete redundant browser dictation (`request-dictation.ts`):** Remove Chrome's separate Web Speech API dictation on `/help` so all voice features use one consistent Gemini Live pipeline and privacy disclosure.
- [ ] **Decide CallSathi separation (Legacy `/dev/voice`, `/calls`, `/settings`, `SessionGateway`):**
  - If this repository is **Veya**, archive or remove the unauthenticated CallSathi routes (`/api/calls`, `/api/settings`, `/ws/session`), legacy UI routes (`/dev/voice`, `/calls`, `/settings`), and CallSathi V5/V6 telephony/Android items from `docs/PLAN.md`.
  - If keeping `/dev/voice` as an internal tool, gate it behind `NODE_ENV === 'development'` (or staff auth) so it isn't exposed in production builds.
- [ ] **Rewrite `README.md` (~150 lines) & sync `PROJECT_GUIDE.html`:** Focus `README.md` on Veya (architecture, routes, setup, env vars, 5-minute demo + seed guide, honest local/demo status, and key architecture decisions). Keep CallSathi history in `docs/WORKLOG.md`, and update or archive `PROJECT_GUIDE.html` once dead routes/files are removed so docs don't go stale.

### Database & Testing Architecture
- [ ] **Replace single-document `ClinicLedger` (`backend/src/services/clinic/store.ts`):**
  - Split the single 8 MiB document into proper MongoDB collections (`clinic_config`, `patients`, `appointments`, `drafts`, `requests`, `operation_receipts`, `audit_events`) with compound indexes and MongoDB transactions.
  - Prevent snapshot-isolation overlap races using **15-minute slot-lock buckets** (`doctorId + slotBucketStart`) rather than just `(doctorId, slotStart)` (since consultations are 30 min and follow-ups are 15 min, and cancelled slots must stay re-bookable).
  - Add TTL expiration indexes for `drafts`, `operation_receipts`, and `audit_events` so storage does not grow unbounded.
  - Persist ephemeral voice ticket intake (`this.request` in `conversation.ts`) alongside drafts instead of holding it only on the WebSocket connection.
  - Share **one** `MongoClient` between `mongo-client.ts` and `store.ts`.
- [ ] **Standardize testing & add CI:** Consolidate ad-hoc `.ts`/`.mjs` scripts into Vitest + Playwright (replacing the 62 KB custom CDP harness in `test-browser-integration.mjs`) and add a GitHub Actions workflow running `typecheck`, `lint`, `build`, and offline tests.

---

## 4. Phase 3 — AI Behavior Evals, Safety & Pilot Deployment Readiness

*(Includes remaining pilot blockers from `docs/CURAAI_IMPLEMENTATION.md` & `docs/PLAN.md`)*

- [ ] **Build 20–30 live Gemini Live behavior evals:** Test real model behavior (not mocked functions) across:
  - Language consistency (stays in Hindi/Hinglish unless explicitly switched).
  - Multi-turn corrections (*"kal 3 baje"* -> *"nahi, 4 baje"*, doctor switch mid-flow).
  - Off-topic / medical advice refusal & clinical callback handoff.
  - Time-to-first-audio latency budget assertions.
- [ ] **Tighten spoken confirmation safety:**
  - Disallow bare `"haan"` in `isGuidedConfirmation()` (`conversation.ts`): require an explicit confirmation phrase (*"yes, confirm"* / *"haan, confirm karo"*) or on-screen tap—never commit on `"haan"`, `"okay"`, `"haan... ruko"`, or `"haan nahi"`.
  - Add negative tests for speaker bleed / coughs immediately after readback ends on physical hardware.
- [ ] **Add idle-silence cap & token cost logging (`voice-bridge.ts`):** Keep the existing 10-minute max session cap (`600000 ms`), add a 60–90s idle-silence disconnect timer so abandoned mics don't burn tokens, and log input/output audio token usage per session to measure real cost per call.
- [ ] **30-minute audio memory soak test:** Stream synthetic PCM for 30 minutes and assert Node heap/RSS and AudioWorklet buffer pool remain flat after warmup.
- [ ] **Production auth, privacy & delivery wiring:**
  - Connect `CURAAI_VERIFY_DELIVERY_URL` to a real email/SMS provider (and test failure/retry behavior).
  - Add a CLI script to generate `CURAAI_STAFF_ACCOUNTS` `scryptSync` hashes safely.
  - Add an explicit startup warning/fail-closed guard so `demoAuth` cannot run unintentionally if `NODE_ENV` is left unset in a deployed environment.
  - Ensure paid-tier Gemini billing is enabled before real patient audio touches it, and update the privacy copy to *"Hum aapki awaaz save nahi karte"* (disclosing Google as live audio processor).

---

## 5. Phase 4 — Verified Product & UX Upgrades

*(Filtered to real gaps not already built in Staff & Patient portals, split so feature work doesn't delay Phases 1–3)*

### Core Pilot UX (High Value, Small Effort)
- [ ] **Actionable Front Desk (`StaffToday`):** Add one-tap `Mark arrived` / `No-show` controls directly on today's rows and highlight upcoming appointments in the next hour.
- [ ] **Override reasons & visible clinical privacy badge:** Require a cancellation/no-show reason in `changeAppointment()`, and show a clear badge on reception/manager views (*"Clinical intake hidden from non-clinical roles"*).
- [ ] **Voice cancellation & rescheduling:** Add `cancel_appointment` / `reschedule_appointment` tools to `ClinicConversation` (behind verified identity + explicit confirmation) so voice users aren't forced back to forms to change a visit.
- [ ] **Visible voice controls:** Add an explicit **Hindi / Hinglish / English** switcher and **"Repeat last reply"** control on `/assistant`.
- [ ] **Confirmation share & bilingual privacy line:** Add WhatsApp / print-friendly share on the confirmation card, display `"Aapki awaaz save nahi hoti"` alongside the English privacy notice, and explain *"Verified via email OTP"* on `/my`.

### Later / Optional (Defer Until After Pilot to Avoid Scope Creep)
- [ ] **Doctor weekly view, leave/blocked slots & slot fill rate:** Expand `DoctorDay` (`/staff/clinical`) with a week view, per-doctor blocked time in clinic settings, and fill-rate / abandoned-draft metrics in `StaffAnalytics`.
- [ ] **Repeat no-show flags & waitlist recovery:** Flag repeated no-shows during booking and notify waitlisted patients when a slot cancels (requires real notification delivery).
- [ ] **Caregiver relationship tag & accessibility controls:** Add an optional relationship label (`Self / Parent / Child`), slower speech pace toggle (`"Dheere boliye"`), and font-size toggle.
