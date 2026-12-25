# Veya V1 & V2 Release Notes (`feat/veya-v1-5-polish-and-qa`)

Summary of all commits on `feat/veya-v1-5-polish-and-qa` relative to `main` (`e21f772`), ready for PR review and merge.

## Commit History

| Commit | Scope | Summary |
|---|---|---|
| `3f9355b` | Checkpoint | Preserved prior Porcelain Gallery & Obsidian redesign and `VEYA_BUILD_SPEC.md` before V1 migration. |
| `79390d7` | Design System | Locked approved 3-surface visual references (`docs/design-references/`): Reference A (Public), Reference B (Patient), Reference C (Staff) with shared `#2563EB` Royal Blue accent. |
| `078df85` | V1.1 Cleanup | Fixed phone mismatch (`TD-01`), removed writes on `GET` (`TD-02`/`TD-04`), fixed auth hot paths (`TD-03`), hardened `trust proxy` / rate limiter / `demoAuth` (`TD-05`/`TD-12`), tightened spoken confirmation (`TD-06`), deleted dead AI v1/v2 engines and Web Speech dictation (`TD-07`). |
| `36c4ac4` | V1.2–V1.4 UI | Three-surface redesign with real Unsplash photos (no AI-generated images), `/services`, static educational `/body-guide` (13 `bodyAreas`), Reference B `/my/*` with `.ics` + `wa.me` share, and Reference C `/staff/*` Today queue. |
| `d393cc8` | V1.5 Safety | Inline 5-rule `confirming` dialog, bounded 4 MiB in-memory `Repeat` PCM replay, `Hinglish \| English` toggle, idempotent `npm run seed`, and 6 mandatory security regression tests (`test:clinic:security`). |
| `737012a` | V1.5 / V2 Prep | `slot-locks.ts` multi-bucket 15-min locking (`--mongo` verified), root `package.json` runner, `.github/workflows/ci.yml`, 90s voice idle timeout + metadata-only token logging, `patientAge` debounce/clear, calendar IST "now" line / shaded hours / prefilled empty slots / CSV export, two-pane Doctor's Day, Reference C analytics/heatmap, printable A4 desk card, and concise Veya `README.md`. |
| `2f39c7e` | `TD-11` DB | Unified CallSathi & Veya onto one pooled `MongoClient` per URI (`getSharedMongoClient`) and replaced the 8 MiB `calendar` doc with `NormalizedClinicStore` (8 indexed collections, TTL indexes, append-only `appendAuditEvent`, safe one-time migration preserving `calendar` backup, replica-set txns auto-detected via `hello.setName`). |
| `ebcdd49` | V2 Companion | Added `patient_concerns` + `patient_profiles` collections and `/api/clinic/companion/*` routes with strict RBAC/per-doctor sharing; added `/my/body-map`, `/my/body-map/[region]`, `/my/health-history`, `/my/doctors`, `/my/profile`, `/my/privacy`, `/my/notifications`; sticky Reference B sidebar + Care active pills. |
| `f8bcb42` | `TD-10`/`14`/`15` | Added Playwright E2E suite (`frontend/e2e/veya.spec.ts`, 6/6 passing), `staff:hash` CLI (`CURAAI_STAFF_ACCOUNTS`), lifted `doctors.max(3)` → `.max(50)`, synced `backend/README.md`, cleared 3 companion lint warnings. |
| `814c788` | `TD-09` Polish | Purged all remaining Porcelain hex literals across `auth-pages.tsx`, `request-pages.tsx`, and `cura.css`; cleared `exhaustive-deps` warnings in `booking-assistant.tsx` (`0` Porcelain hits, `56` pre-existing warnings / `0` errors). |

## Verified Invariants Preserved

- **5 staff roles intact:** `reception`, `clinical`, `billing`, `records`, `manager` — `reception`/`manager` never receive clinical intake; `clinical` sees only assigned visits and explicitly shared `PatientConcern` rows; patients never see `private: true` messages.
- **Explicit grants only:** Matching contact strings never grant cross-patient access.
- **Zero clinic audio/transcript retention:** Verified by `test:clinic:security` and surfaced honestly in `/my/privacy`.
- **Single versioned `BookingDraft` & 5-rule confirmation safety:** Exact version binding, authoritative server review strings, edit invalidation, explicit confirmation (bare `"yes"`/`"haan"` rejected), and disarm on expiry/interruption.
- **Passwordless patient auth:** Email OTP (`/verify`) + `scryptSync` staff auth (`/staff/sign-in`).

## Verification Evidence

- `npm run typecheck`, `npm run lint` (`0` errors, `56` warnings), `npm run build` (`40` routes compiled).
- `npm test` (`11` backend suites + `4` frontend audio suites passed).
- MongoDB integration checks: `test:clinic:normalized`, `test:clinic:mongo`, `test-slot-locks.ts --mongo`, `test-companion.ts --mongo`, and live `callsathi_curaai` migration verified with exact parity and `calendar` backup preserved.
- `npm run test:e2e`: 6/6 Playwright tests passed in `f8bcb42`; on the `814c788` follow-up run, tests 1–5 passed and test 6 triggered the intentional `20/10m` auth rate limit from repeated `127.0.0.1` runs.

## Intentionally Excluded / Non-Blocking Follow-Ups

- `frontend/tsconfig.tsbuildinfo` and `frontend-engineering-resources/` remain uncommitted and excluded from git history.
- Live pilot operations (real OTP webhook, `CURAAI_STAFF_ACCOUNTS`, paid-tier Gemini billing, 20–30 live Hinglish evals, physical-mic QA, 30-min soak test, replacing demo Unsplash photos with clinic-owned photos) are tracked in [`PILOT_READINESS_CHECKLIST.md`](PILOT_READINESS_CHECKLIST.md).
- V3 PHR/EHR stays strictly on hold until all 5 governance/legal/storage/maturity/product gates are signed off.
