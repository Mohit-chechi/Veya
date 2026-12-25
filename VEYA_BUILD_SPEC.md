# VEYA — Repository-Aware Build Specification (`VEYA_BUILD_SPEC.md`)

**Document type:** Authoritative product, UI/UX, architecture & phased implementation specification  
**Repository:** `d:\veyaAi-project` (Next.js 16.5.1 / React 19.3.1 / Tailwind CSS v4 frontend on port `5173`; Express 4.21+ / TypeScript / MongoDB / Gemini Live backend on port `4000`)  
**Status:** Active baseline — supersedes the generic draft spec pasted prior to repository audit  
**Baseline sources of truth:** Actual codebase (commit `e21f772` + current uncommitted working tree), [types.ts](backend/src/services/clinic/types.ts), [clinic-service.ts](backend/src/services/clinic/clinic-service.ts), [clinic.routes.ts](backend/src/routes/clinic/clinic.routes.ts), [auth.ts](backend/src/services/clinic/auth.ts), [store.ts](backend/src/services/clinic/store.ts), [voice-bridge.ts](backend/src/services/clinic/voice-bridge.ts), [conversation.ts](backend/src/services/clinic/conversation.ts), [use-clinic-voice.ts](frontend/src/components/cura/use-clinic-voice.ts), and [MASTER_WORK_PLAN.md](docs/MASTER_WORK_PLAN.md).

> **Legend used throughout this document**
> - **`[EXISTING]`** — Committed & working in the repository today.
> - **`[UNCOMMITTED]`** — Present in the working tree right now (not yet committed in git); preserve logic, reconcile styling before committing.
> - **`[V1]`** — Phase 1: stabilize, clean up, polish existing functionality, and migrate to the approved visual references once committed.
> - **`[V2]`** — Phase 2: lightweight patient health companion on normalized MongoDB collections (no EMR/prescriptions/document vault).
> - **`[V3]`** — Phase 3: full PHR/EHR, document vault, clinician authoring, reputation, and record-grounded AI — **blocked until V3 governance/security gates pass**.
> - **`[DEFERRED / REJECTED]`** — Explicitly out of scope or forbidden by safety/privacy/architecture rules.

---

## 0. Non-Negotiable Rules for Implementation Agents

1. **Repository first, never greenfield.** Extend `frontend/` and `backend/` in place. Do not scaffold a parallel app, duplicate portals (`/app`), or replace existing routes.
2. **Preserve all 5 staff roles and isolation rules.** Never collapse `reception`, `clinical`, `billing`, `records`, and `manager` into fewer roles. Never expose clinical intake (`concern`, `bodyAreas`, `intakeApproved`) to `reception` or `manager` or private `messages` (`private: true`) to patients.
3. **Preserve the shared versioned `BookingDraft` and single voice pipeline.** One server-owned draft edited simultaneously by voice, typed input, and UI clicks via optimistic version concurrency (`version`). All browser microphone capture stays inside `use-clinic-voice.ts` (`PcmConversionManager` + `AudioWorklet` + `PcmPlayback`). Never call `navigator.mediaDevices.getUserMedia()` in UI components.
4. **Preserve zero clinic audio/transcript retention.** The clinic subsystem (`backend/src/services/clinic/`) owns **no** audio recorders, transcript collectors, or post-call summaries. Never persist clinic transcripts or raw audio to MongoDB, `localStorage`, `sessionStorage`, or `indexedDB`.
5. **Preserve the existing email OTP & staff auth flow.** Patient verification stays passwordless email OTP at `/verify` using `cura_session` httpOnly cookies, `adoptDrafts()`, and explicit reception-approved grants (`POST /api/clinic/patients/:id/grant`). Staff sign-in stays at `/staff/sign-in` (`scryptSync` + `timingSafeEqual`). Do **not** add `/login` or `/register` password flows.
6. **Do not invent backend capabilities, clinic facts, doctors, patients, or medical records.** Today's clinic data (`DEFAULT_CLINIC` in [defaults.ts](backend/src/services/clinic/defaults.ts)) and doctor photos (`frontend/public/images/doctor-*.jpg`) are **fictional demo assets** (`demo: true`). Never fabricate ratings (e.g. `4.9`, `1000+ patients`), credentials, reviews, vitals, diagnoses, or consultation outcomes. Show honest empty states.
7. **Do not retire the current Porcelain Gallery & Obsidian theme until both visual reference files are committed to the repository** (see Section 2).
8. **AI safety & emergency rule.** AI never diagnoses, prescribes, alters dosages, interprets reports, or claims a booking/ticket succeeded before server confirmation. Keep the India emergency **`112`** pause (`immediateHelpPaused` / `immediateHelpWords`). Spoken confirmation binds to `draft.version` and server review tokens — never bare acknowledgements.
9. **No forbidden dependencies.** Do **not** install LiveKit (`@livekit/components-react`), GSAP (`ScrambleTextPlugin`), Tremor (`@tremor/react`), `assistant-ui`, `cult-ui`, `Aceternity`, `8bitcn`, or heavy 3D/WebGL packages (per [FRONTEND_UI_GUIDE.md](docs/FRONTEND_UI_GUIDE.md) and mobile performance constraints for India).
10. **Verify every change.** Run `npm --prefix backend run typecheck`, `npm --prefix backend run build`, `npm --prefix frontend run typecheck`, `npm --prefix frontend run lint`, `npm --prefix frontend run build`, relevant test suites, and visually inspect rendered screens at `1440px`, `1280px`, `1024px`, `768px`, `390px`, and `320px`.

---

## 1. Current Repository Baseline (Verified Inventory)

### 1.1 Product Architecture Today

Veya evolved from the legacy **CallSathi** personal AI call receptionist into a **single-clinic, India-based (`Asia/Kolkata`), 3-doctor appointment booking and post-visit support web app**. Both coexist in this repo:

- **Veya Clinic App (active product):** Mounted at `/api/clinic/*` and WebSocket `/ws/clinic`. Uses a separate MongoDB database (`CURAAI_DB_NAME`, default `<MONGODB_DB_NAME>_curaai`, optional `CURAAI_MONGODB_URI`).
- **Legacy CallSathi Prototype (still present, unauthenticated, development-gated):** Mounted at `/api/calls/*`, `/api/settings/*`, WebSocket `/ws/session`, UI routes `/calls`, `/calls/[callId]`, `/dev/voice`, `/settings`, and `backend/local-reference-audio/*.wav`. Uses `MONGODB_DB_NAME` with `calls`, `call_transcript_entries`, and GridFS `call_audio`. **Keep strictly separated from clinic routes and clinic data.**

### 1.2 Authoritative Data Model Today (`[EXISTING]`)

Defined in [types.ts](backend/src/services/clinic/types.ts) and persisted in [store.ts](backend/src/services/clinic/store.ts):

- **Storage engine:** Single MongoDB document (`collection: 'calendar'`, `_id: 'cura-clinic'`) storing the entire `ClinicLedger`, updated via optimistic compare-and-set (`version` field, up to 50 retries) with a **hard 8 MiB document cap** (`CAPACITY_LIMIT`, fails closed).
- **Auth store:** Separate MongoDB collections `sessions` and `challenges` with TTL `expiresAt` indexes in [auth.ts](backend/src/services/clinic/auth.ts) (currently created lazily inside write hot paths — tech debt).
- **Existing entities in `ClinicLedger`:**
  - `config: ClinicConfig` — single clinic (`id: 'cura-clinic'`, `timezone: 'Asia/Kolkata'`), `doctors: Doctor[]` (**hard-capped at `.min(1).max(3)`** in [clinic.routes.ts](backend/src/routes/clinic/clinic.routes.ts#L21)), `holidays`, `bookingWindowDays` (1–90), `cancellationHours` (0–72), `responseHours` (1–168), `languages`, `bodyAreas` (13 plain strings), `faqs`, `immediateHelp`, `demo`.
  - `patients: Patient[]` — `{ id, clinicId, name, contact, grantActorIds, createdBy, createdAt, demo }`. **No** DOB, gender, address, allergies, conditions, or emergency contact today.
  - `drafts: BookingDraft[]` — shared versioned booking/request draft (`version`, `doctorId`, `visitType`, `date`, `slot`, `patientId`, `patientName`, `patientAge?`, `ageSkipped?`, `concern`, `bodyAreas`, `intakeApproved`, `source`, `provenance`, `expiresAt` 1h, `review?` token/version/hash/expiresAt 10m, `appointmentId?`, `immediateHelpPaused?`, `purpose?: 'appointment' | 'request'`).
  - `appointments: Appointment[]` — `visitType: 'consultation' | 'follow_up'` (in-person only), `source: 'manual_web' | 'ai_web' | 'reception' | 'walk_in'`, `status: 'confirmed' | 'arrived' | 'in_consultation' | 'completed' | 'cancelled' | 'no_show'`, `reference: CA-XXXXXXXX`, `fee`, `concern`, `bodyAreas`, `intakeApproved`, `history[]`, `version`.
  - `requests: ClinicRequest[]` — `category: 'scheduling' | 'billing' | 'records' | 'clinical' | 'complaint'`, `status: 'received' | 'assigned' | 'in_progress' | 'waiting_patient' | 'waiting_clinic' | 'resolved' | 'contact_attempted' | 'completed'`, `reference: CR-XXXXXXXX`, `appointmentId?`, `amount?` (billing only), `ownerId?`, `firstHumanResponseAt?`, `resolvedAt?`, `nextAction`, `messages[]` (with `private: boolean`), `history[]`, `version`.
  - `receipts: OperationReceipt[]` — payload-fingerprint-bound idempotency receipts (`confirm`, `cancel`, `reschedule`, `status`, `request`, `request_update`).
  - `events: WorkflowEvent[]` — operational/analytics/audit events (`booking_started`, `booking_reviewed`, `booking_confirmed`, `voice_started`, `voice_failed`, `manual_switch`, `ai_handoff`, `no_availability`, `request_received`, `request_resolved`, `request_reopened`, `human_response`, `record_viewed`, `patient_grant_added`, `settings_changed`, etc.).

- **Entities that DO NOT EXIST anywhere in the clinic backend today:**
  `ClinicalNote`, `Prescription`, `MedicationRecord`, `VitalMeasurement`, `Condition`, `Allergy`, `MedicalRecord` / document upload / GridFS vault, `DoctorCredential` / `CredentialVerification`, `DoctorReview` / ratings / moderation, `Specialty` / `Service` collection (only `doctor.specialty` string + hardcoded map in [public-pages.tsx](frontend/src/components/cura/public-pages.tsx#L10-L14)), `OnlineConsultation`, `Notification`, `PatientConsent` table, `BodyRegion` taxonomy object, `AISummaryDraft`.

### 1.3 Authoritative Role & Permission Matrix (`[EXISTING]`, must be preserved)

Enforced server-side in [clinic-service.ts](backend/src/services/clinic/clinic-service.ts) and [patient-grants.ts](backend/src/services/clinic/patient-grants.ts):

| Role / Actor | Appointments | Clinical Intake (`concern`, `bodyAreas`) | Patients & Grants | Requests (`ClinicRequest`) | Analytics / Events | Clinic Config |
|---|---|---|---|---|---|---|
| **`guest`** | None (401) | None | None | None (401) | None | Read public `/config` & `/slots`; own guest `BookingDraft` |
| **`patient`** | Only patients in `grantActorIds` | Only own `intakeApproved` view | Only granted profiles; create own profile | Own granted patients; public `messages` only (`!m.private`) | None | Read public `/config` & `/slots` |
| **`reception`** | Read/create/reschedule/cancel all; `status` → `arrived`, `no_show` | **Stripped** (`appointmentView`) | List/search (with `contact`), create patient, **`POST /patients/:id/grant`** | `scheduling` only (public + private notes) | None | Read only |
| **`clinical`** | **Only `actor.doctorId === a.doctorId`**; `status` → `in_consultation`, `completed` | **Visible only when `intakeApproved === true`** | **Only patients with an appointment assigned to `actor.doctorId`** (no `contact`) | `clinical` only (and matching `doctorId` if `appointmentId` linked) | None | Read only |
| **`billing`** | None (403) | None | None (403) | `billing` only | None | Read only |
| **`records`** | None (403; empty array in `patientHistory`) | None | List/read patient name/id + `records` requests (no `contact`) | `records` only | None | Read only |
| **`manager`** | Read all | **Stripped** (`appointmentView`) | List/read patient name/id (no `contact`) | `scheduling`, `billing`, `complaint` only (**cannot** see `clinical` or `records`) | Read `/analytics` & `/events` (**excluding** `clinical` & `records` categories) | Read & `PUT /config` (conflict-checked against active visits) |

> **Security invariant:** Contact-string matching never grants access to another patient's record. Reception must explicitly verify identity/relationship/authorization via `POST /api/clinic/patients/:id/grant` (`identityChecked: true, patientAuthorized: true`).

### 1.4 Existing API Surface (`[EXISTING]`, [clinic.routes.ts](backend/src/routes/clinic/clinic.routes.ts))

All mutating routes enforce exact `req.headers.origin === env.FRONTEND_ORIGIN` (`ORIGIN_DENIED` 403).

- **Config & Session:** `GET /api/clinic/config`, `PUT /api/clinic/config` (manager), `GET /api/clinic/session`
- **Auth:** `POST /api/clinic/auth/code`, `POST /api/clinic/auth/verify`, `POST /api/clinic/auth/staff`, `POST /api/clinic/auth/sign-out`
- **Availability:** `GET /api/clinic/slots?doctorId&date&visitType`
- **Patients & Grants:** `GET /api/clinic/patients`, `POST /api/clinic/patients`, `GET /api/clinic/patients/:id`, `POST /api/clinic/patients/:id/grant` (reception)
- **Drafts:** `GET /api/clinic/drafts/current`, `POST /api/clinic/drafts`, `GET /api/clinic/drafts/:id`, `PATCH /api/clinic/drafts/:id`, `POST /api/clinic/drafts/:id/acknowledge-help`, `POST /api/clinic/drafts/:id/review`, `POST /api/clinic/drafts/:id/confirm`
- **Appointments:** `GET /api/clinic/appointments`, `GET /api/clinic/appointments/:id`, `POST /api/clinic/appointments/:id/change` (`cancel` | `reschedule` | `status`)
- **Requests:** `GET /api/clinic/requests`, `POST /api/clinic/requests`, `GET /api/clinic/requests/:id`, `POST /api/clinic/requests/:id/update`
- **Analytics & Telemetry:** `GET /api/clinic/analytics` (manager), `GET /api/clinic/events` (manager), `POST /api/clinic/events`
- **Assistant HTTP:**
  - `POST /api/clinic/assistant/conversation-turn` (`[EXISTING, ACTIVE]` — typed fallback in `conversation.ts`)
  - `POST /api/clinic/assistant/request-session` (`[EXISTING, ACTIVE]` — authenticated `purpose: 'request'` draft)
  - `POST /api/clinic/assistant/turn` (`[LEGACY V1 — TO DELETE in V1 cleanup]`, `assistant.ts`)
  - `POST /api/clinic/assistant/guided-turn` (`[LEGACY V2 — TO DELETE in V1 cleanup]`, `guided-booking.ts`)
- **WebSocket:** `ws(s)://<host>/ws/clinic` (mounted inside `session-gateway.ts` → `ClinicVoiceBridge` in [voice-bridge.ts](backend/src/services/clinic/voice-bridge.ts)). Protocol emits `session.ready`, `clinic.draft`, `clinic.request_draft`, `clinic.request_review_ready`, `clinic.immediate_help`, `clinic.speech_start`, `clinic.error`; accepts `audio.start` (`conversational: true`, `conversationMode: 'appointment' | 'request'`), `audio.stop`, `clinic.arm_confirmation`, and 16 kHz mono s16le PCM frames (20 ms / 640 B). Hard limits: 10-minute session timer (`600000 ms`), 30-second speech readback timer (`30000 ms`).

### 1.5 Current Demo Auth & Environment Variables (`[EXISTING]`)

| Variable | Side | Purpose |
|---|---|---|
| `NODE_ENV`, `PORT` (`4000`), `FRONTEND_ORIGIN` (`http://localhost:5173`), `LOG_LEVEL` | Backend | Core server config ([env.ts](backend/src/config/env.ts)) |
| `MONGODB_URI`, `MONGODB_DB_NAME` | Backend | Legacy CallSathi DB + default base for clinic DB ([database.ts](backend/src/config/database.ts)) |
| `CURAAI_MONGODB_URI`, `CURAAI_DB_NAME` | Backend | Clinic DB override ([store.ts](backend/src/services/clinic/store.ts)) |
| `CURAAI_DEMO_AUTH` | Backend | Defaults to enabled outside `production`; exposes demo OTP code + `@cura.demo` password `CuraDemo!2026` ([auth.ts](backend/src/services/clinic/auth.ts#L53-L86)) |
| `CURAAI_VERIFY_DELIVERY_URL`, `CURAAI_VERIFY_DELIVERY_SECRET` | Backend | HTTPS webhook for production OTP email/SMS delivery |
| `CURAAI_STAFF_ACCOUNTS` | Backend | JSON array of `{ email, salt, passwordHash, role, doctorId? }` (`scryptSync` hex) |
| `GEMINI_API_KEY`, `GEMINI_LIVE_MODEL`, `GEMINI_VOICE`, `GEMINI_SUMMARY_MODEL` | Backend | Gemini Live config ([ai.ts](backend/src/config/ai.ts)) |
| `NEXT_PUBLIC_API_BASE_URL`, `NEXT_PUBLIC_CLINIC_PHONE` | Frontend | Client API base URL and static fallback phone in `error.tsx` |

**Seeded demo staff emails (dev only, never production):** `reception@cura.demo`, `clinical@cura.demo` (`doctorId: 'dr-meera'`), `billing@cura.demo`, `records@cura.demo`, `manager@cura.demo`.

### 1.6 Existing Next.js Route Map (31 `page.tsx` Routes)

| Area | Route | Status | Current Component / Purpose |
|---|---|---|---|
| Public | `/` | `[UNCOMMITTED]` | `VeyaHome` (currently Porcelain & Obsidian) |
| Public | `/assistant` | `[UNCOMMITTED]` | Voice & typed booking studio (`BookingAssistant`) |
| Public | `/book` | `[UNCOMMITTED]` | Shared `BookingDraft` manual + voice booking (`?from=voice_error` banner wired in `book/page.tsx`) |
| Public | `/clinic` | `[EXISTING]` | Address, hours, contact, directions |
| Public | `/doctors` | `[UNCOMMITTED]` | Care team directory with basic search + `doctor-media.ts` portraits |
| Public | `/doctors/[doctorId]` | `[UNCOMMITTED]` | Individual doctor profile, fees, hours, services |
| Public | `/help` | `[EXISTING]` | Guided support request creation (still uses `request-dictation.ts`!) |
| Public | `/privacy` | `[EXISTING]` | Voice processing, retention & access explanation |
| Public | `/verify` | `[UNCOMMITTED]` | Email OTP verification & task resumption (`returnTo`) |
| Patient | `/my` | `[UNCOMMITTED]` | `PatientPortal` overview (OTP summary + sign-out + next visit + lists) |
| Patient | `/my/appointments` | `[EXISTING]` | `PatientPortal appointmentsOnly` |
| Patient | `/my/appointments/[appointmentId]` | `[UNCOMMITTED]` | `AppointmentDetail` (timeline, cancel/reschedule, `Print receipt`) |
| Patient | `/my/requests` | `[EXISTING]` | `PatientPortal requestsOnly` |
| Patient | `/my/requests/[requestId]` | `[EXISTING]` | Public thread, reply, reopen |
| Staff | `/staff/sign-in` | `[UNCOMMITTED]` | Staff `scryptSync` sign-in |
| Staff | `/staff` | `[UNCOMMITTED]` | Today operational queue |
| Staff | `/staff/appointments` | `[UNCOMMITTED]` | Day/week/list calendar |
| Staff | `/staff/appointments/new` | `[EXISTING]` | Reception / walk-in booking |
| Staff | `/staff/appointments/[appointmentId]` | `[EXISTING]` | Staff visit detail (role-scoped) |
| Staff | `/staff/clinical` | `[UNCOMMITTED]` | Doctor's Day assigned visits & clinical callbacks |
| Staff | `/staff/patients` | `[EXISTING]` | Role-scoped patient search |
| Staff | `/staff/patients/[patientId]` | `[EXISTING]` | Role-scoped history + reception grant form (`reception-grant.tsx`) |
| Staff | `/staff/requests` | `[UNCOMMITTED]` | Role-filtered support queue |
| Staff | `/staff/requests/[requestId]` | `[UNCOMMITTED]` | Public/private messages, assign, status, resolve |
| Staff | `/staff/analytics` | `[UNCOMMITTED]` | Manager analytics (already imports `recharts`) |
| Staff | `/staff/analytics/records` | `[EXISTING]` | Drill-down `WorkflowEvent` records |
| Staff | `/staff/settings` | `[EXISTING]` | Clinic config, doctors, fees, hours, holidays, FAQs, immediate help |
| Legacy | `/calls`, `/calls/[callId]`, `/dev/voice`, `/settings` | `[EXISTING]` | CallSathi prototype routes — isolate or gate in V1 |

---

## 2. Visual Direction, Reference Assets & Theme Retirement Gate

### 2.1 Competing Themes Currently in the Repo (History to Clean Up)

| # | Theme | Current Location | Disposition |
|---|---|---|---|
| 1 | Warm Ivory (`#F6F4EF`) + Muted Teal (`#0F5C4D`) | [CURAAI_BLUEPRINT.md](docs/CURAAI_BLUEPRINT.md), [FRONTEND_UI_GUIDE.md](docs/FRONTEND_UI_GUIDE.md) | Retired (mark docs historical) |
| 2 | Bright Clinical Blue (`#2563EB`) + Magic UI + Navy | [.agents/skills/veya-frontend/SKILL.md](.agents/skills/veya-frontend/SKILL.md) | Retired (update `SKILL.md` after ref images land) |
| 3 | **Porcelain Gallery & Obsidian** (`#FDFCFC`, `#0B0B0C`, `#0D0C0B` espresso stage, `Space Grotesk` + `Inter` + `JetBrains Mono`) | Preserved on branch `checkpoint/pre-veya-v1-migration` (`3f9355b`); currently still in `globals.css` until V1.2 code migration | **RETIRED** (pending V1.2 stylesheet replacement) |
| 4 | **Veya Three-Surface Luminous System — common `#2563EB` accent across 3 distinct surface identities** | Saved in `docs/design-references/` and documented in [DESIGN.md](DESIGN.md) | **Ref A, Ref B & Ref C all APPROVED** |

### 2.2 Reference Assets & Approval Status (`docs/design-references/`)

| Surface | Saved Asset | Approval | Surface Identity & Notes |
|---|---|---|---|
| **Public (`/`–`/verify`)** | [reference-a-public-landing.jpg](docs/design-references/reference-a-public-landing.jpg) | **APPROVED** | **Blue, lavender & coral** — `MediCare+` wide light healthcare site: white nav, blue/coral/lavender gradient hero, ice-blue panels, rounded white doctor & service cards, booking panel, `#0B1220` navy footer. Omit fake metrics (`96%`, `144 reviews`, `120+ ICU`, `<5 min`, `24/7`). |
| **Patient (`/my/*`)** | [reference-b-patient-dashboard.png](docs/design-references/reference-b-patient-dashboard.png) | **APPROVED** | **Mint, ice blue & white, with Royal Blue accents** — Generated via **StitchMCP** (`projects/10448509356542877508/screens/87f8dd90777345eeb0875fd7f1a73d84`): airy mint/ice-blue wash, compact sidebar, educational SVG body outline with intake tag pins, 4 flanking white cards (real V1 data + honest `"Not recorded"` state), visit timeline, and `112` emergency box. Implementation fixes in V1.3: no wrapping ref ID pills, no truncated timeline IDs, and amber (`#FFFBEB`/`#B45309`) instead of rose for `"Waiting for clinic"`. |
| **Staff & Clinical (`/staff/*`)** | [reference-c-staff-workspace.jpg](docs/design-references/reference-c-staff-workspace.jpg) | **APPROVED** *(layout + `#2563EB`)* | **Professional operational neutrals with restrained Royal Blue accents** — `MediCore` layout & density (grouped sidebar, rounded workspace frame, pill tabs, 4 tabular KPI cards, horizontal lifecycle tracker, dense queue table). Re-skinned from `MediCore` teal/lime to restrained `#2563EB` accents only. |

**Three distinct surface identities (do NOT flatten all three into one generic blue theme):**
- **Public pages:** Follow Reference A — **blue, lavender, and coral** storytelling with `#2563EB` CTAs, `Plus Jakarta Sans` + `Inter` + `JetBrains Mono`, and `#0B1220` footer.
- **Patient portal (`/my/*`):** Follow Reference B (once visually approved) — **mint, ice blue, and white** with `#2563EB` accents (no coral/lavender marketing gradients). In **V1**, the body outline is a static educational SVG mapped deliberately to the 13 `bodyAreas` intake tags; in **V2**, it becomes the interactive SVG patient body map.
- **Staff & clinical workspace (`/staff/*`):** Follow Reference C — **professional operational neutral surfaces** (`#F4F6F8` / `#FFFFFF`, hairline `#E2E8F0` borders) with **restrained** `#2563EB` accents only; no marketing gradients, no mint wash behind tables, clear separation across all 5 roles.
- **Voice Studio (`/assistant`):** Share Veya's brand tokens while preserving high-contrast readability (`>=16px` body), `VoiceOrb`, 5-rule inline `confirming` dialog, and honest bilingual privacy copy.

*(Porcelain Gallery & Obsidian is formally retired in [DESIGN.md](DESIGN.md) and [.agents/skills/veya-frontend/SKILL.md](.agents/skills/veya-frontend/SKILL.md), preserved on branch `checkpoint/pre-veya-v1-migration`; `frontend/src/app/globals.css` and all application code stay untouched until design review completes and V1.2 begins.)*

### 2.3 Media & Imagery Honesty Rules

- Current assets in `frontend/public/images/` (`hero-voice.jpg`, `clinic-space.jpg`, `doctor-meera.jpg`, `doctor-arjun.jpg`, `doctor-naina.jpg`) are **demo/representative imagery** tied to fictional `DEFAULT_CLINIC` doctors via [doctor-media.ts](frontend/src/components/cura/doctor-media.ts).
- While `clinic.demo === true`, visibly indicate demo/representative status where appropriate.
- **Before any real clinic pilot (`clinic.demo === false`):** Do **not** display stock/AI-generated portraits as real clinic doctors. Use clinic-owned approved portraits or a clean initials fallback (`doctor.initials`).
- Any anatomical illustration (V1 `/body-guide` or V2 `/my/body-map`) must be clearly labeled educational / organizational — **never** a medical scan or diagnostic image.
- Reuse installed `lucide-react`, `motion/react`, `recharts`, and `radix-ui` / `shadcn/ui`. Do **not** ship unapproved Magic UI registry clutter or duplicate stylesheets.

---

## 3. Verified Technical Debt & `MASTER_WORK_PLAN.md` Dependency Tracker

Several items listed as open in [MASTER_WORK_PLAN.md](docs/MASTER_WORK_PLAN.md) have **already been implemented in the uncommitted working tree**. This table reconciles doc vs. actual code so agents do not redo finished work or miss real bugs:

### 3.1 Already Implemented in Uncommitted Work (Do Not Rebuild — Verify & Commit)

| Item | Verified File |
|---|---|
| Custom `404` (`"Yeh page nahi mila."`) & Client `error.tsx` | [not-found.tsx](frontend/src/app/not-found.tsx), [error.tsx](frontend/src/app/error.tsx) *(note phone mismatch below)* |
| Global `OfflineBanner` (`navigator.onLine` + `BackendStatusProvider`) | [provider.tsx](frontend/src/components/cura/provider.tsx#L87-L117) |
| Bilingual privacy copy (`"Hum aapki awaaz save nahi karte · Live voice via Google Gemini"`) | [booking-assistant.tsx](frontend/src/components/cura/booking-assistant.tsx#L274) |
| `/book?from=voice_error` handoff wiring | [booking-assistant.tsx](frontend/src/components/cura/booking-assistant.tsx#L245), [book/page.tsx](frontend/src/app/book/page.tsx#L13) |
| `"Verified via email OTP"` & `Print receipt` (`window.print()`) | [patient-pages.tsx](frontend/src/components/cura/patient-pages.tsx#L26-L62), [globals.css](frontend/src/app/globals.css#L125-L137) |
| Recharts integration inside analytics | [analytics.tsx](frontend/src/components/cura/analytics.tsx#L9-L101) *(still verify accessibility/tabular fallback & plain-language summary)* |

### 3.2 Still Open Technical Debt & Real Bugs (Ordered by V1 Dependency)

| ID | Area | Verified Issue & Exact File | Blocks |
|---|---|---|---|
| **TD-01** | Bug | **`error.tsx` phone mismatch:** Hardcodes `+91 80 4000 1234` ([error.tsx](frontend/src/app/error.tsx#L7)) while `DEFAULT_CLINIC.phone` is `+91 80 5550 0123` ([defaults.ts](backend/src/services/clinic/defaults.ts#L9)). Align via `NEXT_PUBLIC_CLINIC_PHONE`. | V1 polish |
| **TD-02** | Backend bug | **Writes on `GET`:** `ClinicService.config()` mutates the ledger to rename `'CuraAI Clinic'` → `'Veya Clinic'` ([clinic-service.ts](backend/src/services/clinic/clinic-service.ts#L65-L83)); `patientHistory()` reads ledger 3× and calls `mutateLedger()` via `recordView()` on a `GET` ([clinic-service.ts](backend/src/services/clinic/clinic-service.ts#L399-L402)). | V1 stability & V2 DB |
| **TD-03** | Backend bug | **Auth hot-path hygiene:** `ClinicAuth.ensure()` → `startChallenge()` parses `Set-Cookie` back via `responseToken(res)` ([auth.ts](backend/src/services/clinic/auth.ts#L58-L74)); `resolve()` hashes `""` and queries MongoDB when cookie is empty ([auth.ts](backend/src/services/clinic/auth.ts#L54)); `saveSession()`/`saveChallenge()` run `createIndex()` on every write ([auth.ts](backend/src/services/clinic/auth.ts#L32-L35)). | V1 stability |
| **TD-04** | Backend bug | **`try/catch` filtering in `requests()`:** Replace `try { this.requestAccess(...) } catch` ([clinic-service.ts](backend/src/services/clinic/clinic-service.ts#L331-L337)) with a pure `canAccessRequest()` helper. | V1 cleanup |
| **TD-05** | Security | **Rate limiter & proxy config:** `trust proxy` not set in [app.ts](backend/src/app.ts); in-memory `attempts` Map wipes **all** IP counters when `size > 5000` ([clinic.routes.ts](backend/src/routes/clinic/clinic.routes.ts#L38-L39)). Add startup fail-safe preventing accidental `demoAuth` (`CuraDemo!2026`) outside explicit dev/test mode. | Pilot / V1 exit |
| **TD-06** | AI safety | **Bare `"haan"` / `"yes"` spoken confirmation:** `isGuidedConfirmation()` in [guided-booking.ts](backend/src/services/clinic/guided-booking.ts#L23-L27) — **imported directly by** [conversation.ts](backend/src/services/clinic/conversation.ts#L7) — matches bare `"yes"`, `"haan"`, `"han"`. Tighten to explicit confirmation phrases (`"yes, confirm"` / `"haan, confirm karo"` / `"confirm booking"`). | V1 voice safety |
| **TD-07** | Dead code | **Dead V1/V2 assistant engines + Web Speech dictation:** Delete `assistant.ts`, `guided-booking.ts`, `/assistant/turn`, `/assistant/guided-turn`, and unused `guided` / `VEYA_REPLY` / `read_clinic_reply` branches in [voice-bridge.ts](backend/src/services/clinic/voice-bridge.ts) **only after** extracting `immediateHelpWords`, tightened confirmation matcher, `infer`, and `requestedBookingTime` into clean shared helpers consumed by `conversation.ts`. Delete [request-dictation.ts](frontend/src/components/cura/request-dictation.ts) (still imported by [request-pages.tsx](frontend/src/components/cura/request-pages.tsx#L9-L73)) so `/help` uses the single Gemini Live pipeline. | V1 cleanup |
| **TD-08** | Voice UX & cost | **Missing `confirming` UI state, playback amplitude, idle-silence timeout & ephemeral ticket persistence:** `BookingAssistant` lacks an inline 5-rule `confirming` dialog + in-memory `"Repeat"` PCM replay; `pcm-playback.ts` amplitude reactivity not wired via mutable refs + `useReducedMotion()`; `voice-bridge.ts` has 10-min cap (`600000 ms`) but no 60–90s idle-silence disconnect or audio token usage logging; `ClinicConversation.request` ([conversation.ts](backend/src/services/clinic/conversation.ts#L69)) lives only in WS memory and drops on reconnect. | V1 voice UX |
| **TD-09** | Frontend perf/lint | **Compressed files, `oxlint` warnings, `booking.tsx` patches, duplicated audio managers:** Single-line minified-looking files (`staff-pages.tsx`, `request-pages.tsx`, `analytics.tsx`, `patient-pages.tsx`, `auth-pages.tsx`, `clinic-service.ts`, `clinic.routes.ts`, `auth.ts`, `store.ts`); ~28–46 `oxlint` warnings (ref-in-render, effect deps, setState-in-effect); `booking.tsx` refetches `/slots` on `draft?.version` and PATCHes `patientAge` per keystroke; ~1,950 lines duplicated across `microphone.ts`, `raw-audio-worklet.ts`, `pcm-conversion.ts`. | V1 quality |
| **TD-10** | Testing & CI | **Broken `test:curaai` CDP script & AudioWorklet overrun:** Per [WORKLOG.md](docs/WORKLOG.md#L2192-L2193), `test:curaai` failed with `Chrome did not respond to Runtime.evaluate`, and one long mic run triggered the bounded 8-buffer `AudioWorklet` overrun safeguard. Replace 62 KB CDP scripts with Playwright + Vitest + GitHub Actions CI + unified root `npm test`. | V1 exit |
| **TD-11** | Storage ceiling | **Single 8 MiB `ClinicLedger` document** ([store.ts](backend/src/services/clinic/store.ts#L5-L64)) + two separate `MongoClient` instances (`mongo-client.ts` vs `store.ts`). Cannot scale to multi-year patient history, V2 concerns, or V3 EHR. | **Hard blocker for V2 & V3** |
| **TD-12** | Legacy split | Unauthenticated CallSathi routes (`/api/calls`, `/api/settings`, `/ws/session`, `/dev/voice`, `/calls`, `/settings`). Archive or strictly gate behind `NODE_ENV === 'development'` or `manager` auth before deployment. | Pilot / V1 exit |
| **TD-13** | Docs & seed | Rewrite `README.md` (~150 lines) for Veya; update `backend/README.md`; archive/regenerate `PROJECT_GUIDE.html`; update [veya-frontend/SKILL.md](.agents/skills/veya-frontend/SKILL.md); add `npm run seed` (clearly marked `demo: true`). | V1 onboarding |
| **TD-14** | Doctor cap | `clinic.routes.ts` line 21 enforces `doctors.max(3)`. Fine for V1 single-clinic pilot; lift only when needed in V2/V3 with proper directory pagination and index support. | V2/V3 scaling |
| **TD-15** | Pilot ops | Wire real `CURAAI_VERIFY_DELIVERY_URL` OTP provider, CLI helper for `CURAAI_STAFF_ACCOUNTS` `scryptSync` hashes, paid-tier Gemini API billing verification, and 20–30 live Gemini Hinglish behavior evals + physical-mic QA + 30-min audio memory soak test. | Real-patient pilot |

---

## 4. Phased Product Roadmap: V1 → V2 → V3

### V1 — Complete, Stabilize & Visually Migrate Existing Clinic Product

**Goal:** Ship a trustworthy, accessible, visually cohesive **single-clinic voice-first appointment booking & post-visit support platform** matching Reference A (public), Reference B's visual language applied honestly to existing `/my` data, and operational `/staff` workflows — **zero new EHR/PHR backend subsystems**.

#### V1 Exit Gates & Workstreams

1. **V1.0 — Reference Assets & Git Hygiene (Prerequisite)**
   - Commit or reconcile the current uncommitted working tree cleanly (separate from the visual migration).
   - Add `docs/design-references/reference-a-public-landing.png` and `docs/design-references/reference-b-patient-dashboard.png`.
   - Update `DESIGN.md` (retiring Porcelain Gallery & Obsidian), `frontend/src/app/globals.css`, and [.agents/skills/veya-frontend/SKILL.md](.agents/skills/veya-frontend/SKILL.md).

2. **V1.1 — Technical Debt, Cleanup & Security Hardening (`MASTER_WORK_PLAN.md` P1–P2)**
   - Fix **TD-01** through **TD-07** (`error.tsx` phone, GET mutations, auth hot paths, `canAccessRequest()`, `trust proxy` & rate limiter, `demoAuth` fail-safe, tightened spoken confirmation, dead V1/V2 AI deletion + `request-dictation.ts` removal).
   - Format single-line files with Prettier, clear `oxlint` warnings, fix `booking.tsx` `/slots` dependency & `patientAge` debounce, consolidate `BrowserAudioCapture`.
   - Gate or isolate legacy CallSathi routes (`/calls`, `/dev/voice`, `/settings`, `/api/calls`, `/api/settings`, `/ws/session`) — **TD-12**.
   - Add `npm run seed` (`demo: true` flagged fixture data) + concise Veya `README.md` (**TD-13**).

3. **V1.2 — Public Website Migration (Reference A)**
   - Redesign shared header/nav (compact links: Home, Services, Body Guide, Doctors, Clinic, Help + Verify/My Clinic + high-visibility **Book Appointment** CTA; responsive drawer on mobile), hero, cards, footer, and spacing strictly from Reference A tokens.
   - **`/` (`[V1 migrate]`):** Value proposition, **Book myself** + **Talk to Veya** CTAs, real specialties/services derived from `clinic.doctors`, real active doctors (demo-labeled when `clinic.demo`), how Veya works, location/hours/contact, approved `112` emergency notice, FAQs from `clinic.faqs`, no fabricated stats/testimonials.
   - **`/doctors` & `/doctors/[doctorId]` (`[V1 enhance]`):** URL-synced search/filters using **only existing fields** (specialty, name, language, experience, fee), real next-available slot badge (via server endpoint or batched `/slots` helper — no fake times), deep-link into `/book?doctor=...` or `/assistant?doctor=...`. Show `"No verified patient reviews yet"` only if a reviews section is surfaced — or omit reviews until V3.
   - **`/services` (`[V1 new — read-only, derived]`):** Group `clinic.doctors` specialties and approved service descriptions (move hardcoded map from `public-pages.tsx` into `ClinicConfig` or a clean typed catalog — no invented departments).
   - **`/body-guide` (`[V1 new — static SVG educational navigation]`):** Lightweight front/back static SVG (zero 3D/WebGL) using the clinic's existing 13 `bodyAreas` strings in `defaults.ts` mapped deliberately as intake and specialty-discovery groupings — **not** automatically interpreted as anatomical diagnoses or organ locations (with non-localized tags such as `General / multiple areas` and `Unsure` presented as list options beside the graphic). Includes an accessible searchable text-list alternative and links to relevant clinic doctors / `/book`. Explicitly labeled **not a diagnosis or symptom checker**, plus `112` emergency disclaimer.
   - **`/clinic`, `/help`, `/privacy`, `/verify` (`[V1 migrate]`):** Reference A styling; remove `request-dictation.ts` from `/help` in favor of unified Gemini Live voice request intake; keep exact email OTP verification & `returnTo` resumption at `/verify`.
   - **`/book` & `/assistant` (`[V1 enhance]`):**
     - Preserve the single server-owned versioned `BookingDraft` edited simultaneously by voice, typing, and UI clicks.
     - Add inline **`confirming` dialog** implementing the **5 explicit, testable booking confirmation safety rules**:
       1. Confirmation is bound to the exact `BookingDraft.version` (server rejects any mismatch with `DRAFT_CHANGED` / `NEEDS_CONFIRMATION`).
       2. Review content displayed and read back comes strictly from authoritative server state (patient, doctor, date, time, fee, approved note) — never AI paraphrase.
       3. Any draft modification invalidates the previous review token immediately (`draft.review = undefined`).
       4. Outbound voice/barge-in input is gated during readback so speech cannot accidentally confirm; committing requires the Approve button (focus moved to dialog + `aria-live="polite"`) or a tightened explicit confirmation phrase (never bare `"yes"` / `"haan"`).
       5. Expiry (10m review token / ~30s silence disarm), interruption, or failure disarms confirmation, and success UI appears **only** after the server confirms the saved appointment.
     - Wire `pcm-playback.ts` amplitude + mic levels into `<canvas>` via mutable refs guarded by `useReducedMotion()`.
     - Add in-memory last-TTS PCM `"Repeat"` replay (cleared on call end/unmount), visible `Hinglish | English` toggle, idle-silence disconnect (60–90s), audio token usage logging, and server-side persistence of `ClinicConversation.request` draft.
     - Keep explicit voice-error recovery into typed input and `/book?from=voice_error`.
     - Add optional `cancel_appointment` / `reschedule_appointment` voice tools (verified identity + explicit confirmation + idempotency key).

4. **V1.3 — Patient Portal Migration (Reference B Language, Existing Data Only)**
   - **`/my` (`[V1 migrate]`):** Reference B calm mint/sky pastel backdrop + floating rounded white summary cards showing **only real existing data**: Next upcoming appointment, Open support requests count, Verified account/profile names (`grantActorIds`), and Quick Actions (`Book`, `Talk to Veya`, `My visits`, `Get help`). Central visual is an educational care-areas SVG graphic (not fake organ vitals/scans) linking to `/body-guide` and `/my/appointments`. Honest empty states when nothing is booked.
   - **`/my/appointments` & `/my/appointments/[appointmentId]` (`[V1 enhance]`):** Add `.ics` calendar file download, WhatsApp plain-text share (`wa.me/?text=...` — **never** an unauthenticated `/confirm/[token]` link!), visible 4-hour cancellation cutoff countdown/state, and crisp `@media print` receipt layout.
   - **`/my/requests` & `/my/requests/[requestId]` (`[V1 migrate]`):** Preserve public-only thread, reply, and reopen flow with clear clinic/patient authorship.
   - *(Deferred to V2: `/my/body-map`, `/my/health-history`, `/my/records`, `/my/conditions`, `/my/medications`, `/my/notifications`, `/my/assistant` RAG, `/my/profile`, `/my/privacy`.)*

5. **V1.4 — Staff & Clinical Workspace Upgrade (Operational Density, All 5 Roles)**
   - **`/staff` (`[V1 enhance]`):** Today command center — **Arriving Next 60 min**, **Waiting (Checked-in)**, **Later Today**, 4 live KPI cards, one-tap **`Mark arrived`** (keep **`No-show`** behind explicit confirmation since it is terminal), visible *"Clinical intake hidden from non-clinical roles"* privacy badge for `reception` & `manager`.
   - **`/staff/appointments` (`[V1 enhance]`):** Live IST "now" line, shaded non-working/break hours, click-empty-slot → `/staff/appointments/new` prefilled, CSV export on `list` view. Add optional/required cancel/no-show reason + repeat no-show indicator. *(Skip drag-to-reschedule and bulk "mark completed".)*
   - **`/staff/clinical` (`[V1 enhance]`):** Two-pane master-detail Doctor's Day — assigned waiting queue left, selected patient's **approved** intake (`intakeApproved`), `bodyAreas`, prior visits with **that doctor**, and `Start consultation` / `Complete visit` + clinical callbacks right. *(No diagnosis/prescription authoring yet — that is V3.)*
   - **`/staff/requests` & `/staff/patients` (`[V1 migrate]`):** Preserve 5-role queue separation, public vs. private internal staff notes, and reception-approved `POST /patients/:id/grant`.
   - **`/staff/analytics` & `/staff/analytics/records` (`[V1 enhance]`):** Verify `recharts` upgrade with plain-language summary sentences, accessible tabular fallbacks, **Voice vs. Typed vs. Walk-in**, and non-transcript milestone telemetry (`slot_selected`, drop-off step, time-to-book p50/p95).
   - **`/staff/settings` (`[V1 enhance]`):** Add per-doctor blocked time / leave (conflict-checked against active visits) and a printable A4 desk QR poster tab (`/` and `/assistant`).

6. **V1.5 — QA, Evals & Pilot Readiness**
   - Add Vitest + Playwright + GitHub Actions CI (`typecheck`, `lint`, `build`, offline suites); replace broken `test:curaai` CDP harness (**TD-10**).
   - **Mandatory V1 Security & Safety Regression Tests** (must pass in automated suite before pilot/V2):
     - `reception` and `manager` cannot access clinical intake (`concern`, `bodyAreas`, `intakeApproved`) via list, detail, or analytics endpoints.
     - Patients cannot access another patient's profiles, appointments, drafts, or requests (no contact-matching bypass; explicit `grantActorIds` required).
     - Patients cannot read private staff messages (`private: true`) in request threads.
     - Expired, re-issued, or stale (`draft.version` mismatch) booking confirmation tokens fail without creating an appointment.
     - Duplicate/replayed confirmation calls with the same idempotency key return the original result and never create duplicate appointments (and payload mismatch returns `409 KEY_REUSED`).
     - Clinic voice/booking flows never persist raw audio or transcripts to MongoDB (`calls`, `call_transcript_entries`, `call_audio`, or clinic collections) or browser storage (`localStorage`, `sessionStorage`, `indexedDB`).
   - Run 20–30 live Gemini Live Hinglish behavior evals (language lock, multi-turn corrections, medical-advice refusal, `112` pause, Hindi numerals, TTFA latency).
   - Sustained physical-mic / speaker-bleed / `AudioWorklet` buffer-pool tuning + 30-min synthetic PCM soak test.
   - Responsive & WCAG 2.2 AA audit across `1440px`, `1280px`, `1024px`, `768px`, `390px`, `320px` (keyboard focus, contrast, reduced motion, zero overflow, empty/error/offline states).
   - Real OTP delivery (`CURAAI_VERIFY_DELIVERY_URL`), `CURAAI_STAFF_ACCOUNTS` CLI generator, paid-tier Gemini billing confirmation, and clinic policy sign-off before any real patient traffic.

---

### V2 — Lightweight Patient Health Companion (Requires Normalized DB First)

**Hard prerequisite (V2 Entry Gate):** Replace the single-document 8 MiB `ClinicLedger` (**TD-11**) with normalized MongoDB collections + **one shared `MongoClient`** + **MongoDB transactions** using **15-minute slot-lock buckets covering every overlapping interval** (`doctorId + slotBucketStart`) for both fresh booking and rescheduling — e.g., a 30-minute consultation MUST atomically reserve **two** consecutive 15-minute buckets (`[t, t+15m)` and `[t+15m, t+30m)`), a 45-minute visit reserves three, etc., not only the starting bucket — while cancellation/failed reschedule cleanly releases unused buckets so cancelled slots remain re-bookable. Add TTL indexes on `drafts`, `operation_receipts`, and `audit_events`, and split `GET` view-audit logging to append-only events.

Once the DB split is live and verified, V2 adds a **lightweight, patient-reported companion** (still **zero** clinician EMR authoring, **zero** prescriptions, **zero** medical document storage):

| V2 Route / Module | Scope & Data Model | Safety Boundary |
|---|---|---|
| `BodyRegion` + `PatientConcern` (new collection) | Structured body-region taxonomy (expanded cleanly from the 13 `bodyAreas` tags, front/back SVG coordinates) + patient-reported concerns (`patientId`, `regionId`, `description`, `onsetDate?`, `patientReportedSeverity?`, `pattern?`, `status: 'open' | 'resolved'`, `sharedWithDoctorIds[]`, provenance `'patient'`, `createdAt`, `updatedAt`). | Strictly **patient-reported** wording; never auto-converted to a clinical diagnosis. |
| `/my/body-map` & `/my/body-map/[region]` | Interactive front/back **SVG** body map (lazy-loaded, keyboard + text-list alternative) displaying linked patient-reported concerns and clinic visits. Neutral empty state (no alarming red defaults). | Educational & organizational index only. |
| `/my/health-history` | Chronological read-only timeline projected from real `appointments`, `requests`, `patient_concerns`, and patient-safe `audit_events`. | Zero manufactured events; shows event date vs. entry date + source provenance. |
| `/my/doctors` | Clinicians linked to the patient's existing completed/upcoming appointments (`doctorId`, last/next visit, link to public `/doctors/[doctorId]`). | Does not expose private clinician contact info. |
| `/my/profile` | Extended non-clinical patient account details (optional preferred language, emergency contact with clear purpose & data minimization), clearly separating account data from visit history. | Do not collect fields without a real product purpose. |
| `/my/privacy` | Read/manage **real** server-backed sharing (`sharedWithDoctorIds` on concerns, `grantActorIds` caregiver grants visibility/revocation request, safe patient-facing access log from `record_viewed` events, voice processing disclosure). | Never show a toggle that isn't backed by real server state. |
| `Notification` (opt-in, basic) | In-app `/my/notifications` + idempotent appointment confirmation/reminder/request-update hooks backed by a real configured delivery provider (no sensitive clinical text in previews). | Never claim a reminder was sent without provider confirmation. |
| Scale `doctors` cap (`TD-14`) | Lift `doctors.max(3)` if multi-doctor expansion is needed; add proper indexed pagination on `/doctors` & `/staff/patients`. | Preserve clinic-scoped RBAC. |

---

### V3 — Full PHR / EHR, Document Vault, Reputation & Record-Grounded AI

**Hard prerequisites (ALL must be satisfied before starting V3 code):**
1. **Legal & Compliance Review (India):** Qualified legal review of applicable Indian privacy/DPDP, health-data retention, telemedicine practice, and medical-record obligations (no compliance badges or claims without formal sign-off).
2. **Clinical Governance:** Designated clinical owner approving record authoring, signing, correction/amendment workflows, medication safety rules, emergency protocols, and AI guardrails.
3. **Security & Private Storage:** Encrypted private object storage (no public URLs, short-lived signed URLs, server-side MIME/content sniffing, size caps, malware scanning, download audit logging), hardened RBAC + clinician care-relationship enforcement, and independent security testing.
4. **Database & Operational Maturity:** V2 normalized collections + transactions + backups/disaster recovery + monitoring + retention/deletion policies verified in production.
5. **Explicit Product Decision:** Confirmed business intent to operate as a clinical EMR/PHR platform (beyond appointment booking).

**V3 Modules (build only after gates 1–5 pass):**
- **Private Medical Document Vault (`/my/records`, `/my/records/[recordId]`):** Lab/imaging reports, prescriptions, discharge summaries, referrals; private upload/view/download/removal-request flows; OCR/extraction marked machine-generated until clinician-reviewed.
- **Clinician Authoring (`/staff/clinical` extension):** Attributable, timestamped, signed `ClinicalNote`, `Condition`, `Allergy`, `Prescription` / `MedicationRecord`, `VitalMeasurement` (always with unit, timestamp, source), and `CarePlan` / follow-up records with immutable amendment/audit history.
- **Patient Clinical Views (`/my/conditions`, `/my/medications`):** Read-only views of clinician-authored records strictly separated from patient-entered concerns/reminders; correction-request workflow instead of mutating clinician records.
- **Doctor Credential Verification & Verified-Visit Reputation (`/doctors/[doctorId]`, `/staff/settings`):** Secure credential evidence upload, admin verifier audit record (`verifiedAt`, `verifierId`), reviews strictly gated to eligible completed visits, duplicate prevention, abuse reporting, and moderation queue with zero fake scores.
- **Record-Grounded AI Assistant (`/my/assistant`):** Permission-scoped retrieval over authorized records only, mandatory source citations (*"Based on your record dated..."*), draft visit-prep summaries requiring explicit patient review before sharing, hard refusal of diagnosis/prescription/stopping meds, and approved retention policy if any AI metadata is stored.

---

## 5. Explicitly Deferred / Rejected Items

- **Do NOT build `/login` or `/register` password auth** — email OTP (`/verify`) + `scryptSync` staff auth (`/staff/sign-in`) is the approved model.
- **Do NOT build unauthenticated public `/confirm/[token]` booking links** — link-preview crawlers & forwarding leak patient details; use authenticated `/my/appointments/[appointmentId]`, `.ics`, `wa.me` text share, and `@media print`.
- **Do NOT collapse the 5 staff roles** (`reception`, `clinical`, `billing`, `records`, `manager`).
- **Do NOT store raw clinic audio or full transcripts** by default or show transcripts in staff appointment views.
- **Do NOT build drag-to-reschedule calendar or bulk "mark completed"** (breaks mobile/keyboard safety and corrupts attendance analytics).
- **Do NOT build speculative empty `outbox`, `/staff/ops`, `/staff/onboarding`, `/staff/audit`, `/staff/waitlist`, payments, video calls, multi-branch/multi-tenant billing, or AI symptom checkers** in V1.
- **Do NOT install** LiveKit, GSAP `ScrambleTextPlugin`, Tremor, `shadcn.io` Pro, `assistant-ui`, `cult-ui`, `Aceternity`, `8bitcn`, or 3D/WebGL packages.
- **Do NOT display fabricated data** — no placeholder vitals, fake doctor ratings, fake patient reviews, fake response SLAs, or stock portraits misrepresented as real clinicians.

---

## 6. Recommended Execution Order & Definition of Done

1. **Secure the current working tree (Step 1 — DONE):** Checkpoint branch `checkpoint/pre-veya-v1-migration` created at `3f9355b` (`main` untouched at `e21f772`), preserving Porcelain Gallery & Obsidian + docs safely.
2. **Add all three reference assets (Step 2 — DONE):** Saved `reference-a-public-landing.jpg` (`MediCare+`), `reference-b-patient-dashboard.png` (Stitch-generated Veya Patient Portal), and `reference-c-staff-workspace.jpg` (`MediCore` layout reference) in `docs/design-references/`.
3. **Finalize the design system (Step 3 — DONE; `globals.css` swapped in V1.2):** [DESIGN.md](DESIGN.md) and [.agents/skills/veya-frontend/SKILL.md](.agents/skills/veya-frontend/SKILL.md) locked with the common Royal Blue `#2563EB` accent and **three distinct surface identities** (Public: blue/lavender/coral; Patient: mint/ice-blue/white; Staff: neutral operational). **Reference A, B & C all APPROVED.**
4. **Execute V1.1 technical cleanup (IN PROGRESS):** Fix `TD-01`–`TD-07` (including `error.tsx`, `provider.tsx`, and `request-pages.tsx` phone mismatch), clean dead AI code + `request-dictation.ts`, gate CallSathi legacy routes, and verify builds + regression tests before expanding UI.
5. **Implement V1.2–V1.5:** Redesign public website (Reference A), patient portal `/my/*` (Reference B language on real existing data), and staff workspace `/staff/*` (operational density, all 5 roles) separately; finish Voice Studio 5-rule `confirming` dialog + playback reactivity; run Vitest/Playwright/CI, all 6 security regression tests, 20–30 live Gemini Hinglish evals, physical-mic QA, 30-min soak test, 6-viewport responsive & WCAG 2.2 AA audit, real OTP delivery, and pilot sign-off.
6. **Only then begin V2:** Normalize the database (multi-bucket 15-min slot locks across every overlapping interval + shared `MongoClient` + transactions) before introducing the lightweight patient health companion.
7. **Only after all 5 V3 legal/clinical/security/storage/product gates are signed off:** start **V3** (full PHR/EHR).

### V1 Definition of Done
- Public visitor can discover clinic services, search/filter real doctors, explore the static educational body guide, and book via manual form or live voice using the single shared versioned `BookingDraft`.
- Verified patient (`email OTP`) can view their own granted appointments and support requests in a Reference B-styled `/my` overview with honest empty states, download `.ics`, share via WhatsApp text, print receipts, reschedule/cancel within policy, and submit/reopen support requests.
- All 5 staff roles (`reception`, `clinical`, `billing`, `records`, `manager`) complete their authorized workflows without seeing data outside their role, and `reception`/`manager` never receive clinical intake notes.
- Zero fabricated stats/reviews/vitals/records; zero clinic audio/transcript persistence; zero console errors; zero horizontal overflow from `320px` to `1440px`; `typecheck`, `lint`, `build`, unit/API tests, Playwright E2E, and live Gemini evals pass.
