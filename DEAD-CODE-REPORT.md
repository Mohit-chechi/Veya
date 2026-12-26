# Veya AI — Dead-Code, Asset & Performance Hygiene Audit (`DEAD-CODE-REPORT.md`)

> **Audit only — zero files deleted or modified.**
> Generated after the approved Concept A SVG rollout, 10-doctor demo expansion, and lazy-loaded CC BY 4.0 3D anatomy integration. No suspected dead code below has been removed; approve specific reversible chunks before cleanup begins.

**Scan baseline:** Node static scan across `frontend/src`, `frontend/e2e`, `frontend/public`, `backend/src`, `docs/`, `package.json` manifests, and `.next/static/chunks`.

---

## Executive Summary

| Category | Findings | Estimated Impact / Footprint | Recommended Priority |
| :--- | :---: | :--- | :--- |
| **Unreferenced `components/ui/*` (Magic UI / shadcn leftovers)** | `9` files | `24.9 KB` source (zero runtime bloat, clutter + lint noise) | **Chunk 1 — Low risk** |
| **Unused images (`frontend/public/images/`)** | `2` files | `164.6 KB` static assets | **Chunk 1 — Low risk** |
| **Gitignored scratch bloat (`backend/tmp/`)** | `10,421` files | **`777.17 MB` disk** (old Chrome profiles + stale MongoDB copy) | **Chunk 1 — Safe disk cleanup** |
| **Porcelain design remnants** | `2` files (`7` hexes) | Design-system drift (`not-found.tsx`, `booking-assistant.tsx`) | **Chunk 2 — Low risk** |
| **Duplicate lookups & duplicated 2D body SVG** | `3` clusters | Maintainability drift (services, specialties, 2D outline) | **Chunk 2 — Low/Medium risk** |
| **Abandoned / legacy CallSathi surface & voice stack** | `~20` FE + `~11` BE files | Large maintenance burden; already gated out of prod APIs | **Chunk 3 — Needs product decision** |
| **Legacy `CallSathi` / `CuraAI` naming remnants** | `23` FE + `25` BE files | Naming confusion (NOT dead; requires careful DB/cookie migration if renamed) | **Hold — Documented** |
| **Outdated docs, stray root files & CI script gap** | `6+` items | Stale `docs/*.md`, `777 MB` tmp, `test:staff-lifecycle` missing from root `test:backend` | **Chunk 4 — Low risk** |
| **Build & bundle observations** | `1` lazy chunk (`1,015.4 KB`) | Three.js/R3F/Drei properly isolated to `/body-guide` & `/my/body-map` (`0 KB` on `/` & `/staff`) | **No cleanup needed** |

---

## 1. Unused Frontend Components (`0` Cross-File Imports)

Verified via full-repo scan across `frontend/src` and `frontend/e2e`:

| File Path | Size | Usage Evidence | Risk | Recommendation |
| :--- | :---: | :--- | :---: | :--- |
| `frontend/src/components/ui/animated-grid-pattern.tsx` | `4.6 KB` | `0` imports (also triggers `react(set-state-in-effect)` lint warning) | Low | Remove in Chunk 1 |
| `frontend/src/components/ui/animated-shiny-text.tsx` | `1.1 KB` | `0` imports | Low | Remove in Chunk 1 |
| `frontend/src/components/ui/bento-grid.tsx` | `3.6 KB` | `0` imports | Low | Remove in Chunk 1 |
| `frontend/src/components/ui/blur-fade.tsx` | `2.7 KB` | `0` imports | Low | Remove in Chunk 1 |
| `frontend/src/components/ui/border-beam.tsx` | `2.4 KB` | `0` imports | Low | Remove in Chunk 1 |
| `frontend/src/components/ui/dot-pattern.tsx` | `4.9 KB` | `0` imports | Low | Remove in Chunk 1 |
| `frontend/src/components/ui/marquee.tsx` | `1.8 KB` | `0` imports | Low | Remove in Chunk 1 |
| `frontend/src/components/ui/separator.tsx` | `0.7 KB` | `0` imports | Low | Remove (or keep only if planned for future forms) |
| `frontend/src/components/ui/shimmer-button.tsx` | `3.1 KB` | `0` imports | Low | Remove in Chunk 1 |

*(Note: `accordion.tsx`, `badge.tsx`, `button.tsx`, `card.tsx`, `collapsible.tsx`, `skeleton.tsx`, and `voice-orb.tsx` ARE actively used.)*

---

## 2. Duplicate Components & Business Logic

| Area | Duplicate Locations | Evidence & Drift Risk | Recommendation |
| :--- | :--- | :--- | :--- |
| **Specialty image & copy maps** | `frontend/src/components/cura/services-page.tsx`, `veya-home.tsx`, `public-pages.tsx` | `SERVICE_IMAGES` duplicated in 2 files; `SERVICE_DETAILS` / `SERVICE_SUMMARIES` / `services` duplicated in 3 files. Adding a speciality requires editing 3 files. | Extract a single `frontend/src/components/cura/specialties.ts` source of truth (Chunk 2). |
| **2D Fallback Body Outline SVG** | `frontend/src/components/cura/body-guide-page.tsx` & `companion-pages.tsx` | Nearly identical inline `<svg viewBox="0 0 240 420">` human silhouette and pin loop duplicated in both routes. | Extract `BodyOutlineSvg` helper next to `anatomy-viewer-loader.tsx` (Chunk 2). |
| **Doctor photo mapping** | `frontend/src/components/cura/doctor-media.ts` (cleanly centralized!) | Uses `clinic-space.jpg` in `auth-pages.tsx` & `public-pages.tsx` (intentional). | No change needed. |

---

## 3. Abandoned / Legacy CallSathi Pages, Voice Modules & Backend Services

All legacy CallSathi HTTP routes (`/api/calls`, `/api/settings`) are **already gated off in production** in `backend/src/app.ts:74-77` unless `ENABLE_LEGACY_CALLSATHI=true`. However, their frontend routes, voice stacks, backend services, and tests still live in the repo and contribute a large share of `oxlint` warnings (`useRawAudioCapture`, `useSessionSocket`, `test-pcm-streaming`, `test-pcm-converter`).

### 3A. Frontend Legacy CallSathi Routes & Components
| File / Route | Refs | Evidence | Risk | Recommendation |
| :--- | :---: | :--- | :---: | :--- |
| `frontend/src/app/calls/page.tsx` + `components/calls-list-view.tsx` (`14.6 KB`) | `1` | Legacy CallSathi call history list; routed through `app-shell.tsx` | Medium | Archive/remove only if CallSathi history view is no longer needed |
| `frontend/src/app/calls/[callId]/page.tsx` + `components/call-detail-view.tsx` (`22 KB`) | `1` | Legacy CallSathi audio/transcript viewer (clinic Veya saves zero audio) | Medium | Same as above |
| `frontend/src/app/dev/voice/page.tsx` + `components/voice-home-view.tsx` (`9.1 KB`) | `1` | Legacy voice lab; imports `diagnostics-workbench.tsx` (`45.5 KB`) & `live-conversation-stage.tsx` (`18.3 KB`) | Medium | Decide whether to keep `/dev/voice` for Gemini Live audio diagnostics |
| `frontend/src/app/settings/page.tsx` + `components/settings-view.tsx` (`17.8 KB`) | `1` | Legacy CallSathi assistant settings (separate from `/staff/settings`) | Medium | Confirm unused before removing |
| `frontend/src/components/app-shell.tsx` (`6.1 KB`) | `1` | Used exclusively by `provider.tsx` when `legacy` routes (`/dev`, `/calls`, `/settings`) match | Medium | Keep as long as legacy routes exist; remove together |
| `frontend/src/components/diagnostics-workbench.tsx` (`45.5 KB`), `input-meter.tsx` (`2.7 KB`), `live-conversation-stage.tsx` (`18.3 KB`) | `1` each | Reachable only via `/dev/voice` | Medium | Keep only if retaining `/dev/voice` |
| `frontend/src/hooks/useRawAudioCapture.ts`, `useSessionSocket.ts`, `useMicrophone.ts`, `useVoiceConversation.ts` | Legacy-only | Used only by `/dev/voice`, `settings-view`, `diagnostics-workbench` (clinic `/assistant` uses `cura/use-clinic-voice.ts` instead!) | Medium | Confirm `/dev/voice` decision first |
| `frontend/src/api/calls.ts`, `frontend/src/api/settings.ts` | Legacy-only | Used by `/calls` and `/settings` legacy views | Medium | Remove only with legacy routes |
| `frontend/src/services/*.ts` (`audio-constraints`, `microphone`, `pcm-conversion`, `pcm-converter`, `pcm-playback`, `pcm-streaming`, `raw-audio-worklet`, `session-socket`) | Shared / tests | **Do NOT blindly delete:** verify which PCM/worklet files `cura/use-clinic-voice.ts` and `test:worklet`/`test:pcm`/`test:lifecycle`/`test:streaming` import! | **High** | Audit individual imports before touching |

*(Note: `request-dictation.ts` and `live-voice.ts` have `0` references — already removed in an earlier pass!)*

### 3B. Backend Legacy CallSathi Routes & Services
| File Path | Size | Refs | Notes | Risk |
| :--- | :---: | :---: | :--- | :---: |
| `backend/src/routes/calls.routes.ts` | `8 KB` | `3` | Mounted in `app.ts` only outside prod (or `ENABLE_LEGACY_CALLSATHI=true`) | Medium |
| `backend/src/routes/settings.routes.ts` | `2.3 KB` | `2` | Same production gate in `app.ts` | Medium |
| `backend/src/services/calls/*` (`call-repository.ts`, `call-summary.service.ts`, `call-types.ts`, `pcm-track-recorder.ts`, `transcript-collector.ts`) | `24.4 KB` | Internal | Legacy call recording/transcript stack (separate from zero-retention clinic booking) | Medium |
| `backend/src/services/settings/settings-repository.ts` | `4.8 KB` | `3` | Legacy settings persistence | Medium |
| `backend/src/services/session/session-gateway.ts` | `53.3 KB` | `4` | Check carefully: used by `/dev/voice` & `test:session` AND shares WebSocket infra with `voice-bridge.ts`? Verify before touching | **High** |
| `backend/src/scripts/test-ai-offline.ts`, `test-saved-conversations.ts`, `test-session-gateway.ts`, `test-wav-synthetic.ts`, `check-gemini-*.ts` | `117 KB` | CLI scripts | Referenced by `backend/package.json` & root `test:backend` (`ci.yml`) | Low (keep while scripts remain) |

*(Note: `backend/src/routes/clinic/*`, `services/clinic/*`, `companion.routes.ts`, `patient-grants.ts`, `staff-accounts.ts`, `normalized-store.ts`, `slot-locks.ts`, `voice-bridge.ts`, `conversation.ts`, `auth.ts` are **ALL actively wired and tested**.)*

---

## 4. Unused NPM Dependencies & Low-Hit Packages

Exact regex import scan across `src/`, `e2e/`, `next.config.ts`, `postcss.config.mjs`, and `components.json`:

| Manifest | Package | Import Hits | Verdict |
| :--- | :--- | :---: | :--- |
| `frontend/package.json` | `react-dom` (`^19.3.1`) | `0` direct imports | **Keep (required peer dependency of Next.js & React 19)** |
| `frontend/package.json` | `tailwindcss`, `@tailwindcss/postcss`, `clsx`, `tailwind-merge` | `1` each | **Keep (used in CSS / `lib/utils.ts`)** |
| `frontend/package.json` | `@react-three/fiber`, `@react-three/drei`, `three` | `1+` | **Keep (approved Phase 2 lazy 3D anatomy)** |
| `backend/package.json` | `helmet`, `pino` | `1` each | **Keep (active security headers in `app.ts` & logger in `utils/logger.ts`)** |

**Result:** **Zero genuinely unused runtime dependencies found** in either `frontend/package.json` or `backend/package.json`. *(Confirm `devDependencies` like `tw-animate-css` before removing — used by `globals.css`.)*

---

## 5. Porcelain & Legacy Brand Remnants

### 5A. Confirmed Retired Porcelain Theme Hexes (Safe to Align in Chunk 2)
| File Path | Hexes Found | Risk | Recommendation |
| :--- | :--- | :---: | :--- |
| `frontend/src/app/not-found.tsx` (lines 7, 8, 10, 11, 14) | `#FDFCFC`, `#E8E7E2`, `#787771`, `#0B0B0C`, `#5C5B57` | Low | Replace with approved `#F8FAFC`, `#E2E8F0`, `#64748B`, `#0F172A`, `#475569` |
| `frontend/src/components/cura/booking-assistant.tsx` (line 61) | `#2F2D29`, `#C8C5BE` | Low | Replace with approved `#334155`, `#CBD5E1` / dark button tokens |

### 5B. `CallSathi` / `CuraAI` / `callsathi_curaai` Naming Remnants (`23` FE + `25` BE files)
- **Do NOT bulk-rename blindly:** MongoDB database name (`callsathi_curaai`), `CURAAI_DEMO_AUTH`, `CURAAI_STAFF_ACCOUNTS`, `cura_session` cookie, and `CURAAI_VERIFY_DELIVERY_URL` are live environment/runtime contracts.
- Frontend remnants cluster inside legacy CallSathi files (`api/calls.ts`, `api/settings.ts`, `api/health.ts`, `app-shell.tsx`, `call-detail-view.tsx`, `live-conversation-stage.tsx`, `settings-view.tsx`, `hooks/useVoiceConversation.ts`, `services/*`, `scripts/test-*`).
- Recommendation: keep env/DB identifiers stable unless planning an explicit migration; rename only user-facing text when cleaning up legacy modules.

---

## 6. Unused Assets (`frontend/public/`), Fonts, SVGs & 3D Files

| Asset Path | Size | Refs | Verdict & Recommendation |
| :--- | :---: | :---: | :--- |
| `frontend/public/images/hero-doctor.jpg` | `67.4 KB` | **`0`** | Unused leftover — remove in Chunk 1 |
| `frontend/public/images/hero-voice.jpg` | `97.2 KB` | **`0`** | Unused leftover (replaced by icon cards on `/services` and `/` in Phase 2) — remove in Chunk 1 |
| `frontend/public/images/clinic-hospital.jpg`, `clinic-space.jpg`, `doctor-arjun.jpg`, `doctor-meera.jpg`, `doctor-naina.jpg`, `service-family.jpg`, `service-medicine.jpg`, `service-ortho.jpg` | `855 KB` | `1–2` each | **Active** — keep (all demo assets while `clinic.demo === true`) |
| `frontend/public/brand/*.svg` (`9` files) | `~4.5 KB` | `0` runtime | **Source master SVGs** (Concept A paths are inlined in `Brand` and `app/icon.svg` for zero extra HTTP requests). Keep as canonical brand kit! |
| `frontend/public/models/anatomy-male.glb` | `7.26 MiB` (`7,614,076 B`) | `1` | **Active** — lazy-loaded on `/body-guide` & `/my/body-map` only |
| `frontend/public/models/anatomy-female.glb` | `7.76 MiB` (`8,134,732 B`) | `1` | **Active** — loaded only when user selects `Female` |
| `frontend/public/models/catalog.json`, `ATTRIBUTION.md`, `LICENSE-MODELS.md` | `26.3 KB` | `1+` | **Active & legally required (CC BY 4.0)** — keep |
| `frontend/public/worklets/audio-capture-processor.js` | `5 KB` | `3` | **Active** — required by `use-clinic-voice.ts` |

*(Fonts: loaded via `next/font/google` in `layout.tsx` — zero orphaned local font files in `public/`.)*

---

## 7. Disk Bloat, Stray Root Folders & Documentation Drift

| Path | Size / Status | Notes & Recommendation |
| :--- | :---: | :--- |
| **`backend/tmp/`** (gitignored) | **`777.17 MB`** (`10,421` files) | Contains stale Chrome profiles (`callsathi-chrome-*` ~`296 MB`, `curaai-chrome` `55.65 MB`, `veya-*-check-*` ~`130 MB`, `scoped_dir*` ~`54 MB`), stale `curaai-mongo` (`207.44 MB`), and `*.tmp` (`22.7 MB`). Safe to purge when no dev scripts use them. |
| `frontend-engineering-resources/` (untracked) | Pre-existing | Untracked reference dump outside app runtime — confirm if still wanted locally or move outside repo. |
| `frontend-blueprints/BLUEPRINTS.md` | Pre-existing | Static blueprint doc; verify whether superseded by `DESIGN.md` & `VEYA_BUILD_SPEC.md`. |
| `PROJECT_GUIDE.html` | `264.4 KB` | Root standalone HTML guide — verify if still current after Veya Phase 2. |
| `docs/CURAAI_BLUEPRINT.md` (`40.4 KB`), `CURAAI_IMPLEMENTATION.md` (`11.9 KB`), `PLAN.md` (`64.6 KB`), `WORKLOG.md` (`204.9 KB`) | Dec 11–12 | Historical CuraAI/CallSathi docs — mark clearly as archived or move to `docs/archive/`. |
| `docs/design-references/*` | `2.68 MB` | **Keep** — approved visual references A, B, and C cited by `DESIGN.md` and `AGENTS.md`. |
| `frontend/tsconfig.tsbuildinfo` | Modified | TypeScript incremental build cache — consider adding `*.tsbuildinfo` to `.gitignore`. |
| **Root `package.json` `test:backend` script** | **Contract gap** | Runs 11 backend suites, but **omits `test:staff-lifecycle`**! Add `npm --prefix backend run test:staff-lifecycle` in Chunk 4. |
| **Broken/outdated `README.md` items** | Doc drift | Still says "6 security tests" (now `10`), "static educational `/body-guide`" (now lazy 3D + 2D fallback), omits `/staff/team` and `test:staff-lifecycle`. |
| **API contract check** | Clean | All clinic endpoints in `routes/clinic/clinic.routes.ts`, `companion.routes.ts`, and `patient-grants.ts` match `frontend/src/api/clinic.ts` + `companion-pages.tsx` + `staff-team.tsx`. |

---

## 8. Performance & Bundle Baseline Comparison (Pre-3D vs Post-3D)

| Metric | Pre-3D Baseline | Post-3D Current | Notes |
| :--- | :---: | :---: | :--- |
| `.next/static/chunks` total | `49` files / `2,046.8 KB` | `54` files / `3,100.7 KB` | `+1,053.9 KB` raw across build output |
| Isolated 3D lazy chunk (`26-tlquozn2-a.js`) | — | **`1,015.4 KB`** | **Loaded ONLY on `/body-guide` and `/my/body-map`** |
| 3D chunk or `.glb` fetched on `/` | `false` | **`false` (`0 KB`)** | Zero regression on public homepage |
| 3D chunk or `.glb` fetched on `/staff` | `false` | **`false` (`0 KB`)** | Zero regression on staff workspace |
| Male GLB load (Chrome SwiftShader) | — | **`611 ms`** (`7.26 MiB`) | `1,026,032` tris · `75` draw calls · `128` meshes · `59.5 MB` JS heap |
| Female GLB load (after Male disposed) | — | **`1,508 ms`** (`7.76 MiB`) | `1,168,999` tris · `80` draw calls · `133` meshes · `83.1 MB` JS heap |
| `frameloop` mode | — | **`demand`** | `0%` idle GPU usage; renders only on orbit/zoom/interaction |

### Optimization Opportunities (Non-Urgent)
- `anatomy-male.glb` / `anatomy-female.glb` are **~1M triangles each** (`7.3–7.8 MiB`). On mid-range laptops and modern phones, `frameloop="demand"` + `dpr={[1, 1.25]}` mobile keeps usage responsive; for slower 3G networks, a future pass could produce decimated mobile LODs (~250k tris, ~2 MB) while preserving the CC BY 4.0 attribution.
- `frontend/src/components/cura/cura.css` (`45.3 KB`) + `veya.css` (`16.2 KB`) + `workflows.css` (`9.3 KB`) + `conversation.css` (`9.2 KB`): inspect later for superseded rules once legacy routes are decided.
- Existing `62` pre-existing `oxlint` warnings (plus `4` React Compiler advisories in the new 3D files) — zero errors.

---

## Suggested Reversible Cleanup Plan (Awaiting Your Approval)

1. **Chunk 1 (Zero risk):** Remove the `9` unused `components/ui/*` files (`24.9 KB`), `2` unused images (`hero-doctor.jpg`, `hero-voice.jpg`), and confirm purging `backend/tmp/` (`777.17 MB`).
2. **Chunk 2 (Low risk):** Fix the `7` Porcelain hex tokens (`not-found.tsx`, `booking-assistant.tsx:61`), unify `SERVICE_IMAGES`/`SERVICE_DETAILS`/`SERVICE_SUMMARIES` into `specialties.ts`, and extract shared `BodyOutlineSvg`.
3. **Chunk 3 (Product decision required):** Decide whether to **keep** or **archive/remove** the legacy CallSathi routes (`/calls`, `/dev/voice`, `/settings`) and their backend counterparts.
4. **Chunk 4 (Docs & CI hygiene):** Add `test:staff-lifecycle` to root `package.json`, add `*.tsbuildinfo` to `.gitignore`, update `README.md`, and mark historical Dec 11–12 `docs/*.md` as archived.

---

## Execution Log & Verified Chunk 3 Dependency Review

### Chunk 1 — Executed
- Removed `9` unused `components/ui/*` files (`animated-grid-pattern`, `animated-shiny-text`, `bento-grid`, `blur-fade`, `border-beam`, `dot-pattern`, `marquee`, `separator`, `shimmer-button`) and `2` unused images (`hero-doctor.jpg`, `hero-voice.jpg`) after confirming `0` dynamic/string hits across `frontend/src`, `frontend/e2e`, `frontend/public`, and `backend/src`.
- Cleaned `29` stale `backend/tmp/` Chrome profiles and `*.tmp` files (`567 MB` freed). **Preserved** `backend/tmp/curaai-mongo` (`207.44 MB`), `audio`, `recordings`, `node-compile-cache`, and `tsx-chech`.

### Chunk 2 — Executed
- Replaced `7` retired Porcelain hex tokens (`not-found.tsx`, `booking-assistant.tsx:61`) with approved Veya palette tokens.
- Consolidated `SERVICE_IMAGES`, `SERVICE_DETAILS`, `SERVICE_SUMMARIES`, and `services` into `frontend/src/components/cura/specialties.ts` (used by `services-page.tsx`, `veya-home.tsx`, `public-pages.tsx`).
- Extracted duplicated 2D inline `<svg>` outline into `frontend/src/components/cura/body-outline-svg.tsx` (used by `body-guide-page.tsx` and `companion-pages.tsx`).

### Chunk 3 — Dependency Review Findings (HELD INTACT — Zero Deletions)
Active Veya voice features **DO depend on** parts of the original CallSathi foundation:
1. **`backend/src/services/session/session-gateway.ts`** is imported directly by **`backend/src/server.ts:5`** — it owns the WebSocket server handling live upgrades (including `/ws/clinic` routing into `voice-bridge.ts`). **Do NOT delete.**
2. **`frontend/src/services/pcm-conversion.ts`** and **`frontend/src/services/pcm-playback.ts`** are imported directly by **`frontend/src/components/cura/use-clinic-voice.ts`** (active `/assistant` voice booking pipeline), along with `pcm-converter.ts`, `raw-audio-worklet.ts`, `microphone.ts`, `audio-constraints.ts` used by the offline frontend tests (`test:worklet`, `test:pcm`, `test:lifecycle`, `test:streaming`). **Do NOT delete.**
3. **`backend/src/services/ai/gemini-live.service.ts`** and **`backend/src/config/assistant-persona.ts`** are imported directly by **`backend/src/services/clinic/voice-bridge.ts`**. **Do NOT delete.**
4. **Confirmed isolated from Veya clinic booking (safe candidates for a future separate cleanup once dev-diagnostics preference is decided):** `backend/src/routes/calls.routes.ts`, `settings.routes.ts`, `services/calls/*`, `services/settings/*`, frontend `/calls`, `/calls/[callId]`, `/dev/voice`, `/settings`, `app-shell.tsx`, `calls-list-view.tsx`, `call-detail-view.tsx`, `voice-home-view.tsx`, `diagnostics-workbench.tsx`, `input-meter.tsx`, `live-conversation-stage.tsx`, `settings-view.tsx`, `api/calls.ts`, `api/settings.ts`, and hooks `useRawAudioCapture`, `useSessionSocket`, `useMicrophone`, `useVoiceConversation`. Left untouched and gated out of production (`ENABLE_LEGACY_CALLSATHI`).

### Chunk 4 — Executed
- Added `test:staff-lifecycle` to root `package.json` `test:backend` script.
- Added `*.tsbuildinfo` to `.gitignore`.
- Updated `README.md` to reflect 10 demo doctors, Concept A logo, lazy CC BY 4.0 3D anatomy, `/staff/team`, 10 security + 10 staff lifecycle tests, and `ui-gate.mjs`.
- Moved `CURAAI_BLUEPRINT.md`, `CURAAI_IMPLEMENTATION.md`, `PLAN.md`, and `WORKLOG.md` into `docs/archive/` (preserved history, zero deletion). Preserved `docs/design-references/*` and `frontend-engineering-resources/`.
