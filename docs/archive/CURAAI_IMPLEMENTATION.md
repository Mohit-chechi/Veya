# CuraAI — implementation and verification

CuraAI is the clinic experience built on the existing CallSathi voice foundation. The workspace and historical personal calls were preserved; no bulk database migration or repository rename is required. `docs/CURAAI_BLUEPRINT.md` remains the product brief.

## Run locally

Prerequisites: Node 22.19+ (frontend scripts use native TypeScript support), npm, and a writable MongoDB instance. The frontend stays on port **5173**, Express on **4000**.

```powershell
npm --prefix backend install
npm --prefix frontend install
npm --prefix backend run dev
# In another terminal:
npm --prefix frontend run dev
```

Production build:

```powershell
npm --prefix backend run build
npm --prefix frontend run build
npm --prefix backend run start
npm --prefix frontend run start
```

Set `NODE_ENV=production` explicitly in production. Configure HTTPS UI/API under the same site, exact `FRONTEND_ORIGIN`, real verification delivery and provisioned staff accounts. Public browsing is unauthenticated; verified patient actions and staff actions are checked by Express, not by navigation.

### Data boundary

- Legacy personal calls: configured `MONGODB_DB_NAME`, unchanged `calls`, `call_transcript_entries`, `call_audio` and personal settings.
- Clinic: `CURAAI_DB_NAME`, default `<MONGODB_DB_NAME>_curaai`. Optional `CURAAI_MONGODB_URI` can use a different MongoDB instance without moving legacy data.
- Clinic raw audio, full transcripts and automatic post-call summaries are **not stored**. Gemini still processes microphone audio during explicitly started voice sessions.
- Clinic dates use Asia/Kolkata. Storage uses UTC instants.

### Local disk-space workaround used during verification

The original MongoDB service’s C: drive had too little free space to create test indexes. It was not changed and no original records were removed. A separate MongoDB 8.2 instance was launched on D: at port 27018:

```powershell
# Create a new dedicated data directory first.
& "C:\Program Files\MongoDB\Server\8.2\bin\mongod.exe" --dbpath "D:\CALLai-Project\backend\tmp\curaai-mongo" --port 27018 --bind_ip 127.0.0.1
# Backend terminal:
$env:CURAAI_MONGODB_URI = 'mongodb://127.0.0.1:27018'
npm --prefix backend run dev
```

Use your installed MongoDB path. Do not point this command at an existing service’s live data directory. `backend/tmp` is ignored. The default backend still uses your configured MongoDB unless the override is supplied.

## Fictional demo access

Development uses an explicitly labeled code delivery simulation by default; the screen displays the code and says no email was sent. Set `CURAAI_DEMO_AUTH=false` to disable it. Production always disables demo authentication.

Demo staff email addresses:

- `reception@cura.demo`
- `clinical@cura.demo` (assigned to Dr. Meera)
- `billing@cura.demo`
- `records@cura.demo`
- `manager@cura.demo`

Development-only password: `CuraDemo!2026`. These are fictional fixture accounts, not real clinic credentials.

For production contact-code delivery, configure `CURAAI_VERIFY_DELIVERY_URL` and `CURAAI_VERIFY_DELIVERY_SECRET`. The adapter posts `{ contact, code, expiresInSeconds }` to your approved HTTPS delivery endpoint. No configured provider means verification is unavailable, not silently simulated.

Provision staff through `CURAAI_STAFF_ACCOUNTS`, a JSON array of `{ email, salt, passwordHash, role, doctorId? }`. `passwordHash` is the hex result of Node `scryptSync(password, salt, 64)`. Keep this server-side configuration secret. Never send roles from a public form. Rotate and revoke credentials through deployment configuration and sessions.

## Pages and workflows

### Patient

- `/`: clinic home, two booking entry paths, care team, clinic hours/contact and help.
- `/doctors`, `/doctors/[doctorId]`: illustrated fictional profiles, fees/durations and booking links.
- `/book`: one server-owned draft for manual fields, editable tags, voice and typing; live slots, verification handoff, explicit review and saved confirmation.
- `/verify`: email code, resend/edit-contact and safe return to the original task.
- `/my`, `/my/appointments`, `/my/appointments/[appointmentId]`: private portal, timeline, cancellation and original-preserving rescheduling.
- `/help`, `/my/requests`, `/my/requests/[requestId]`: patient-reviewed, visit-linked requests, public updates, reply and reopening.
- `/clinic`, `/privacy`: contact, hours, directions illustration, voice processing/retention and access explanations.

### Staff

- `/staff/sign-in`, `/staff`: role-based access and Today queues.
- `/staff/appointments`: day/week calendar, status/search filters, list view, detail drawer; `/new` for reception/walk-in booking; `/[appointmentId]` for full detail.
- `/staff/requests`, `/staff/requests/[requestId]`: responsible-role queues, assignment, public/private updates, explicit outcomes and reopening history.
- `/staff/clinical`: Doctor’s Day with assigned approved intake and restricted callbacks.
- `/staff/patients`, `/staff/patients/[patientId]`: scoped history and explicit reception-approved account grants.
- `/staff/analytics`, `/staff/analytics/records`: recorded appointment/source/attendance, support/response/resolution/backlog and assistant events, plus matching filtered records.
- `/staff/settings`: configurable doctors, fees, durations, hours/days, closures, policies and immediate-help text.

Personal-call history/settings remain at `/calls` and `/settings`; the old console and diagnostics moved to `/dev/voice`. They are not linked from patient navigation. Legacy HTTP routes remain environment-gated; they are not a public production authentication solution.

## Correctness and privacy

The one-clinic scheduling store uses **MongoDB compare-and-set on a bounded clinic ledger**. A successful save atomically commits the current schedule check, overlap check, appointment, draft, immutable operation receipt and events. This works on standalone MongoDB and across competing Node processes without relying on a process mutex. Schedules cannot be changed in a way that silently displaces existing active visits. Failure or a version race changes nothing.

Confirm/cancel/reschedule/request operations use payload-bound keys. Retries return their original result; an old retry never restores an appointment cancelled later. If rescheduling fails, the original remains. Material draft edits invalidate review. Assistant proposals are revision-bound; explicit edits are rebased and delayed AI is rejected. Voice manual-edit sync fences the old Gemini generation.

Patient access is via explicit grants, not contact matches. Reception-created profiles can receive a checked grant after reception verifies identity/relationship/authorization. Billing, records, complaint and clinical requests have separate permissions. Managers do not automatically see clinical requests or intake. Patient-visible updates and private staff notes are separated.

Spoken confirmation uses a server-issued review challenge, not a tentative “okay” or model assertion. In browsers with speech synthesis, a fixed readback presents the review; only an exact finalized challenge phrase in an armed epoch can call the booking service. On-screen confirmation remains available. This path needs physical-device/live transcription QA before a pilot.

## Verification commands

```powershell
npm --prefix backend run typecheck
npm --prefix backend run build
npm --prefix backend run test:wav
npm --prefix backend run test:ai
npm --prefix backend run test:session
npm --prefix backend run test:calls
npm --prefix backend run test:clinic
npm --prefix backend run test:clinic:http
npm --prefix backend run test:clinic:voice
npm --prefix backend run test:clinic:extended
npm --prefix backend run test:clinic:mongo
npm --prefix frontend run typecheck
npm --prefix frontend run lint
npm --prefix frontend run build
npm --prefix frontend run test:worklet
npm --prefix frontend run test:pcm
npm --prefix frontend run test:lifecycle
npm --prefix frontend run test:streaming
npm --prefix frontend run test:browser
```

`test:calls` and `test:clinic:mongo` use isolated databases. Supply a writable `MONGODB_URI`; do not run destructive test cleanup against a real patient database. Existing `test:calls` drops only its timestamp-named test database. Clinic tests use their own timestamp-named database.

CuraAI browser fixture (actual UI/Express services, only contact delivery and Gemini simulated):

```powershell
# First build both apps, then start a fresh frontend on 5175:
node frontend/node_modules/next/dist/bin/next start frontend -p 5175
# Second terminal:
$env:FRONTEND_ORIGIN = 'http://localhost:5175'
npm --prefix backend run test:clinic:fixture
# Third terminal:
npm --prefix frontend run test:curaai
```

Screenshots are saved to ignored `frontend/test-output/curaai`. Use a fresh Next server after rebuilding; an old production process may still reference removed asset hashes.

### Evidence recorded during implementation

- Backend/frontend builds and type checks passed. Frontend lint exited 0 with warnings; existing and new React effect/dependency warnings remain.
- Existing offline AI, gateway, WAV, worklet, PCM, lifecycle and streaming regressions passed.
- Existing Mongo saved-call suite passed on the isolated D: instance; original C: instance failed only for disk space.
- Existing browser voice suite passed after relocating its navigation to `/dev/voice`, preserving capture/playback/interruption/end/save/error/diagnostic coverage.
- Focused tests passed concurrent same-slot and partial overlaps, lost-response replay, changed confirmation, stale AI, failed reschedule, later-action retries, schedule conflicts, cross-patient/clinic/doctor/role access, private messages and clinical callback attempts.
- HTTP tests passed code verification/draft handoff, single-use code, Origin rejection and staff credentials.
- Clinic voice tests passed simulated PCM/tool updates and exact challenge confirmation; no personal audio/call/transcript artifacts are created by clinic state.
- A live Gemini clinic check returned real reply audio and draft events with `Knee / leg`; backend relative-date resolution produced Friday `2026-12-18`. No appointment was created by that check. This is not physical-microphone speech-quality verification.
- Browser journeys passed desktop 1440px and mobile 390px, voice simulation → slot click → typed correction → verification → saved booking, reception calendar/booking, visit-linked billing request/portal and analytics drill-down.

## Remaining pilot limitations

- **Bounded pilot storage:** one clinic ledger is capped at 8 MiB and fails closed. This is intentionally not a multi-clinic/high-volume architecture. Partition/archive with transactional guards before sustained clinic use; do not silently drop receipts or history.
- Contact delivery and demo staff accounts need real provisioning. No SMS provider, payments, reminders, document attachments/delivery or multi-branch features are implemented. Help offers optional device speech recognition with explicit provider-processing disclosure; device support/live dictation still needs a live check.
- Typed fallback is a disclosed rule-based intake helper, not an offline LLM. It handles common relative dates/body-area phrases; ambiguous or medical inputs go to editable fields/reception/clinical help.
- Live Gemini was checked through text-in/audio-out and structured tools; physical mic quality, Hinglish variations, interruptions during readback, and spoken-confirmation transcription need live-device pilot QA.
- Charts show recorded operational data, not inferred satisfaction. No-shows require known outcomes. No fabricated paid/refunded amounts, ratings, satisfaction or response guarantees are shown.
- The clinic must approve policies, fees, schedules, emergency wording, consent/retention and access administration before real patient use. This development demo is not a deployed clinical decision system.
