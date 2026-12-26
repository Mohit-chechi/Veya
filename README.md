# Veya — Voice-First Single-Clinic Appointments & Support

Veya is an India-based (`Asia/Kolkata`), single-clinic appointment booking and post-visit support web app built on Next.js 16 (App Router, React 19, Tailwind CSS v4), Express 4 (TypeScript), MongoDB, and the Gemini Live API.

> **Demo notice:** Default clinic details, doctor profiles, and photos in `frontend/public/images/` are fictional demo assets (`clinic.demo === true`). Never display stock imagery or demo records as real clinicians or patient medical records in production.

---

## Core Surfaces (Three Distinct Visual Identities, Shared `#2563EB` Accent)

1. **Public website (`/`–`/verify`)** — Reference A (blue, lavender, coral): clinic discovery, Concept A `veya` SVG logo & favicon, `/services`, interactive lazy-loaded CC BY 4.0 3D anatomy `/body-guide` (with accessible 2D SVG outline & searchable 13-tag fallback), URL-filterable `/doctors` (`10` demo doctors across `10` specialities), `/clinic`, `/help`, `/privacy`, and `/verify` passwordless email OTP sign-in.
2. **Patient portal (`/my/*`)** — Reference B (mint, ice blue, white): granted upcoming appointments, `.ics` calendar export, WhatsApp plain-text share, printable receipts, support request threads, interactive 3D/2D `/my/body-map`, and honest empty states for unrecorded clinical data.
3. **Staff & clinical workspace (`/staff/*`)** — Reference C (neutral operational `#F4F6F8` / `#FFFFFF` with restrained `#2563EB` accents): strict five-role isolation across `reception`, `clinical`, `billing`, `records`, and `manager`, including live operational overview (`/staff`) and manager-only managed staff directory (`/staff/team`).
4. **Booking & Voice Studio (`/book`, `/assistant`)** — Shared server-owned versioned `BookingDraft` edited simultaneously by live Gemini Live voice, typed input, and UI clicks, with an inline 5-rule confirmation dialog, bounded in-memory last-TTS PCM `Repeat` replay, `Hinglish | English` toggle, and `112` emergency pause.

---

## Non-Negotiable Architecture & Safety Rules

- **Five staff roles preserved:** `reception`, `clinical`, `billing`, `records`, `manager`. Reception and manager never receive clinical intake (`concern`, `bodyAreas`, `intakeApproved`). Patients never see `private: true` staff notes.
- **Explicit caregiver/patient grants:** Matching contact strings never grant access; reception verifies identity/authorization via `POST /api/clinic/patients/:id/grant`.
- **Zero clinic audio/transcript retention:** The clinic subsystem persists no raw audio, transcripts, or call recordings to MongoDB or browser storage.
- **Passwordless patient auth:** Email OTP (`/verify`) via `cura_session` httpOnly cookies; staff sign-in at `/staff/sign-in` (`scryptSync` + `timingSafeEqual`).
- **5-rule booking confirmation:** Bound to exact `BookingDraft.version`, authoritative server review values, invalidation on edit, explicit confirmation (bare `"yes"`/`"haan"` rejected), and disarm on expiry/interruption/failure.
- **Legacy isolation:** Legacy CallSathi HTTP routes (`/api/calls`, `/api/settings`) are disabled in production unless `ENABLE_LEGACY_CALLSATHI=true`.

---

## Local Development

### Prerequisites
- Node.js `>= 22`
- Local MongoDB (standalone or replica set) running on `mongodb://127.0.0.1:27017`
- Optional: `GEMINI_API_KEY` and `GEMINI_LIVE_MODEL` in `backend/.env` for live voice (offline tests and typed booking work without it)

### Start servers
```bash
# 1. Install dependencies
npm --prefix backend ci
npm --prefix frontend ci

# 2. Run backend (defaults to PORT in backend/.env; local dev uses 4003)
npm --prefix backend run dev

# 3. Run frontend (http://localhost:5173)
npm --prefix frontend run dev

# 4. Seed demo appointments/requests into local MongoDB (refuses if clinic.demo === false)
npm run seed
```

### Demo Staff Accounts (development only, when `CURAAI_DEMO_AUTH` is enabled)
Password for all `@cura.demo` accounts: `CuraDemo!2026`

| Email | Role | Scope |
|---|---|---|
| `reception@cura.demo` | `reception` | Shared calendar, check-in, patient grants, scheduling requests (no clinical intake) |
| `clinical@cura.demo` | `clinical` (`dr-meera`) | Assigned visits, approved intake, clinical callbacks |
| `billing@cura.demo` | `billing` | Billing requests only |
| `records@cura.demo` | `records` | Records requests and basic patient IDs |
| `manager@cura.demo` | `manager` | Analytics, clinic settings, non-clinical complaints/scheduling/billing |

---

## Verification & CI Commands

Root scripts (`package.json`) mirror `.github/workflows/ci.yml`:

```bash
npm run typecheck      # Backend tsc --noEmit + Frontend next typegen & tsc --noEmit
npm run lint           # Frontend oxlint
npm run build          # Production build for backend & frontend
npm run test:backend   # Offline backend suites incl. 10 security tests, 10 staff lifecycle tests & V2 slot locks
npm run test:frontend  # Offline AudioWorklet, PCM resampler, lifecycle & streaming tests
npm test               # Runs test:backend + test:frontend
npm run test:e2e       # Playwright E2E across public, OTP + V2 companion, and 5 staff roles
node scripts/ui-gate.mjs # Static Layer 1 UI checks (0 failures target)
```

Generate a production staff account hash (`CURAAI_STAFF_ACCOUNTS`):

```powershell
$env:STAFF_PASSWORD = "replace-with-strong-12+-char-password"
npm --prefix backend run staff:hash -- --email desk@clinic.in --role reception
```

Optional MongoDB integration verification (uses isolated temporary databases and drops them cleanly):

```bash
npm --prefix backend run test:clinic:normalized
npm --prefix backend run test:clinic:mongo
npm --prefix backend exec -- tsx src/scripts/clinic/test-slot-locks.ts --mongo
```

---

## Authoritative Documentation

- [`VEYA_BUILD_SPEC.md`](VEYA_BUILD_SPEC.md) — Authoritative V1 / V2 / V3 roadmap, API surface, role matrix, and tech-debt tracker (`TD-01`–`TD-15`).
- [`DESIGN.md`](DESIGN.md) — Approved three-surface visual system and design references (`docs/design-references/`).
- [`docs/MASTER_WORK_PLAN.md`](docs/MASTER_WORK_PLAN.md) — Historical master plan & engineering backlog.
- [`docs/archive/CURAAI_IMPLEMENTATION.md`](docs/archive/CURAAI_IMPLEMENTATION.md) — Archived CuraAI clinic setup & legacy CallSathi voice engine history.
- [`DEAD-CODE-REPORT.md`](DEAD-CODE-REPORT.md) — Codebase hygiene audit, Chunk 3 CallSathi dependency map, and cleanup record.
- [`backend/README.md`](backend/README.md) — Backend environment and script reference.
