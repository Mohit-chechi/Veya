# Veya Frontend UI & Component Guide

Verified evaluation of every UI library, AI skill, and design reference discussed for upgrading Veya's voice assistant (`/assistant`), patient flows, and staff dashboard (`/staff`).

> **Current Frontend Stack (Verified in `frontend/`):**
> - **Framework:** Next.js `16.5.1` (App Router) + React `19.3.1` + TypeScript
> - **Styling:** Tailwind CSS v4 (`@tailwindcss/postcss`, `@theme inline` in `src/app/globals.css`) + `tw-animate-css` + custom CSS (`cura.css`, `workflows.css`, `veya.css`, `conversation.css`)
> - **Components & Animation:** `shadcn/ui` (`new-york`, `stone`, CSS variables in `components.json`), `radix-ui` (`1.8.4`), `lucide-react`, and **`motion` (`15.0.2`) already installed**
> - **Audio Pipeline:** Single `AudioWorklet` + `PcmConversionManager` + `PcmPlayback` inside `src/components/cura/use-clinic-voice.ts`

---

## 1. Master Triage: Accepted vs. Rejected

### A. Code Libraries & Components (Use in Codebase)

| Resource | Decision | Free / License | Reason & Exact Usage Rule |
|---|---|---|---|
| **Motion (`motion.dev/docs/react`)** | ✅ **ACCEPT (Already Installed)** | MIT (`motion@^15.0.2` in `package.json`) | Already installed and used in `staff-pages.tsx`. Use `motion/react` + `AnimatePresence` for state badges, transcript turns, memory chips, and confirmation cards. **Never** animate 60fps audio bars with Motion—use `<canvas>` + `requestAnimationFrame`. Respect `prefers-reduced-motion`. |
| **ElevenLabs UI Waveform (`ui.elevenlabs.io/docs/components/waveform`)** | ✅ **ACCEPT (Selective Canvas Only)** | Open-source shadcn copy-paste | Great `requestAnimationFrame` + DPR-aware `<canvas>` waveform (`ScrollingWaveform`, `StaticWaveform`, `<Waveform data={...} />`). **CRITICAL:** Do **NOT** use `MicrophoneWaveform` because it opens its own `getUserMedia()` stream and will conflict with `use-clinic-voice.ts`. Feed levels from your existing mic + `PcmPlayback` into `<Waveform data={levels} />` instead. |
| **shadcn/ui Charts (`ui.shadcn.com/docs/components/chart`)** | ✅ **ACCEPT (Best for Staff Analytics)** | MIT / official CLI | Natively supports **React 19 + Tailwind CSS v4** (`Recharts v3`), installs cleanly via `npx shadcn@latest add chart`, and automatically matches `globals.css` CSS variables (`#0F5C4D` teal). Better fit than Tremor or `shadcn.io`. |
| **shadcn AI Elements — Confirmation Pattern (`ui.shadcn.com/docs/ai-elements`)** | ✅ **ACCEPT (UI Pattern Only)** | MIT (`npx shadcn@latest add item button`) | Use the clean `Item` + `Approve` / `Deny` button confirmation card pattern for Veya's booking/request review gate. **Do not** adopt Vercel AI SDK `useChat` hooks—keep wired to Veya's `/drafts/:id/review` and `/confirm` API. |
| **Origin UI (`originui.com`)** | ✅ **ACCEPT (Selective Copy-Paste)** | MIT copy-paste | Great accessible Radix + Tailwind blocks for OTP 6-digit code input (`/verify`), search boxes (`/staff/patients`, `/doctors`), and request timelines (`/my/requests/[id]`). Copy only needed components; keep CSS variables aligned with `globals.css`. |
| **Animate UI (`animate-ui.com`) & Motion Primitives (`motion-primitives.com`)** | 🟡 **ACCEPT SELECTIVELY** | MIT | Good for subtle Linear/Vercel-style transitions on existing Radix dialogs/tabs/drawers. Copy single small components only—avoid pulling in decorative marketing effects. |
| **Kibo UI (`kibo-ui.com`)** | 🟡 **DEFER TO PHASE 4** | MIT CLI | Useful later for complex blocks (weekly doctor calendar/Gantt or Kanban waitlist queue). Do not add before core cleanup and DB refactoring are complete. |
| **Tremor (`tremor.so`)** | ❌ **REJECT (Use shadcn Charts)** | Open-source | `@tremor/react` historically targeted React 18 peer deps and requires extra Tremor CSS setup, whereas official `ui.shadcn.com/docs/components/chart` works out-of-the-box with React 19.3 + Tailwind v4. |
| **shadcn.io (`shadcn.io`)** | ❌ **REJECT** | Freemium (Pro paywall for blocks/CLI/MCP) | Previews are free, but full block source code & CLI/MCP access require a paid Pro subscription. Official `shadcn/ui` + `originui` cover Veya cleanly for free. |
| **LiveKit Agents UI (`docs.livekit.io/frontends/agents-ui`, `shadcnregistry.com/agents-ui`)** | ❌ **REJECT PACKAGE (Steal Design Concepts Only)** | Apache/MIT | Coupled to `@livekit/components-react` rooms and audio tracks. **Do not install.** Copy only the state-to-visual idea (idle vs. listening vs. thinking vs. speaking) and autoplay-unlock awareness (`Start Audio`, already handled by `playback.resume()`). |
| **assistant-ui (`assistant-ui.com`)** | ❌ **REJECT** | MIT | Built for ChatGPT-style markdown text threads and branching. Veya is a **voice-first structured clinic form + booking canvas**, not a general chatbot. |
| **cult-ui (`cult-ui.com`)** | ❌ **REJECT** | Mixed MIT + Paid Pro blocks | Unnecessary overlap with official `shadcn/ui` AI Elements `Item` + `Confirmation` pattern; Pro agent blocks are paid. |
| **21st.dev, ReUI (`reui.io`), Magic UI (`magicui.design`)** | ❌ **REJECT** | Mixed | Mixing community registries and flashy marketing UI (`magicui`) breaks visual consistency across Veya's calm clinical interface and increases CSS/component sprawl. |
| **GSAP + ScrambleText (`gsap.com/docs/v3/Plugins/ScrambleTextPlugin/`)** | ❌ **REJECT** | Commercial/GSAP license | Scrambling/glitching text looks broken or untrustworthy in healthcare and hurts readability for elderly/low-literacy users. |
| **Aceternity UI, 8bitcn / Neobrutalism** | ❌ **REJECT** | Mixed | Glowing particle beams, retro pixel styles, and heavy animations clash directly with calm medical UX and hurt mobile performance. |

---

### B. AI Skills & Design/Inspiration Links

| Resource | Decision | What It Actually Is | How to Use (or Ignore) |
|---|---|---|---|
| **Taste Skill (`tasteskill.dev`)** | ✅ **ACCEPT (Ruleset Reference)** | Open-source AI coding skill/prompt rules against generic "AI slop" | Use its strict typography, spacing, and anti-template discipline—**overriding** any generic SaaS dark/neon style with Veya's calm clinical palette and accessibility rules. |
| **Muzli Dashboards (`muz.li/inspiration/dashboard-inspiration/`)** | ✅ **ACCEPT (Visual Reference Only)** | Curated gallery (CarePulse, MediFlex, Health Records, iCarePro) | Use **only** for palette, whitespace, and light-mode healthcare hierarchy (*soft neutral surfaces, one teal accent, status colors reserved strictly for statuses*). Ignore fake metrics. |
| **Fuselab Design Guide (`fuselabcreative.com/design-inspiration-sites/`)** | ✅ **ACCEPT (Principle)** | UX article on data-heavy dashboards | Follow its core rule: *"Galleries for style, real products for structure"*—design for empty tables, late patients, failed APIs, and daily staff repetition. |
| **Mobbin, Grafana Play, USGS Earthquakes** | ✅ **ACCEPT (Structure Reference)** | Shipped product flows & live map/table patterns | Check Mobbin for OTP/booking/settings ergonomics; check Grafana/USGS for filterable tables paired with detail views. |
| **Dribbble, Land-book, SiteInspire, Data Viz Project** | 🟡 **LOW PRIORITY (Visual Check Only)** | Design galleries / chart selection guide | Use Data Viz Project only to choose the right chart type (bar vs. heatmap); never copy Dribbble's missing empty/error states. |
| **MotionSites (`motionsites.ai/design/vertex3d-login`)** | ❌ **REJECT** | Paid cinematic/3D landing-page prompt library | Cloning 3D WebGL login/hero pages hurts cheap Android phones, battery life, and accessibility. |
| **Thinking Gods (`thinkingods.com/ebook`), Awwwards, Game UI DB, HUDS+GUIS** | ❌ **REJECT** | Agency portfolio / experimental web / sci-fi game HUDs | Sci-fi HUDs and Awwwards scroll/nav experiments slow down clinic receptionists and confuse elderly patients. |

---

## 2. Critical Fixes Verified Against Veya's Current Voice Code

Before redesigning `frontend/src/components/cura/booking-assistant.tsx`:

1. **You already have the core state machine & CSS reduced-motion:**
   - `use-clinic-voice.ts` + `booking-assistant.tsx` already handle `idle`, `connecting`, `requesting`, `listening`, `thinking`, `speaking`, and `muted`.
   - **Real missing piece #1:** Add an explicit **`confirming` / `reviewReady`** state inside `BookingAssistant` (currently review/confirm lives only in the right-hand column of `booking.tsx`).
   - **Real missing piece #2:** Expose **Veya's speaking audio amplitude** from `pcm-playback.ts` (`AnalyserNode` or sample peak) and/or a small frequency bar array from `use-clinic-voice.ts` so the visual reacts to **both** the patient speaking and Veya speaking.
2. **Choose light vs. dark intentionally for `.conversation-studio`:**
   - Currently `src/app/globals.css` uses warm ivory (`#F6F4EF`) + deep teal (`#0F5C4D`), while `conversation.css` renders `.conversation-studio` as a dark forest card (`#161c1b`). Either keep that intentional dark studio contrast or unify it to warm ivory/white—do not mix conflicting CSS rules blindly.
3. **Accurate bilingual privacy copy:**
   - Display `"Hum aapki awaaz save nahi karte · Live voice via Google Gemini"` visibly in `idle` and `listening` states (never claim `"saved nowhere"` when Gemini Live processes live audio).

---

## 3. Ready-to-Use Prompt for Your AI IDE

When redesigning the voice assistant UI, pass **only** the relevant files + verified references:

```text
Inspect these existing files first:
- frontend/src/components/cura/booking-assistant.tsx
- frontend/src/components/cura/use-clinic-voice.ts
- frontend/src/services/pcm-playback.ts
- frontend/src/components/cura/conversation.css
- frontend/src/components/cura/booking.tsx
- frontend/src/app/globals.css

Optional references to read:
- https://ui.elevenlabs.io/docs/components/waveform (canvas DPR + rAF rendering only; DO NOT use MicrophoneWaveform)
- https://ui.shadcn.com/docs/ai-elements (Item + Approve/Deny Confirmation card layout only)

Requirements:
1. Reuse the single audio pipeline in use-clinic-voice.ts. NEVER call getUserMedia() in UI components.
2. Expose amplitude/band data for BOTH mic input (use-clinic-voice.ts) and assistant playback (pcm-playback.ts) using mutable refs + a canvas requestAnimationFrame loop—NEVER trigger React setState on audio frames, and guard the rAF loop in JS with Motion's `useReducedMotion()`.
3. Use already-installed `motion/react` (`motion@^15.0.2`) with AnimatePresence ONLY for state transitions, transcript turns, memory pills, and the confirming card—never for 60fps bar DOM nodes.
4. Support clear visible states in plain Hinglish/English:
   - idle ("Ready — bol kar start karein")
   - listening ("Sun rahi hoon..." — snap here immediately on barge-in `audio.interrupted` and mark interrupted turn)
   - thinking ("Check kar rahi hoon..." — sweep/progress animation)
   - speaking ("Veya bol rahi hai...")
   - confirming (5-rule safety spec: bind confirm token to `draft.version`, freeze/dim visualizer & disable barge-in during readback, render authoritative server strings only, commit ONLY via Approve button or explicit `"yes, confirm"`/`"haan, confirm karo"`—never bare `"haan"`, and drop back to listening after ~30s silence; move keyboard focus to Approve inside `role="dialog"` / region)
   - error/reconnect (inline `"Voice unavailable"` state + typed input right inside `/assistant`, plus `/book?from=voice_error` fallback)
   - muted & typed fallback (always usable with no mic)
5. `"Repeat"` button replays the ephemeral in-memory last assistant PCM buffer (cleared on call end/unmount). NEVER store transcripts in `localStorage`, `sessionStorage`, or `indexedDB`.
6. Keep readable type (>=16–18px body), keyboard focus, `aria-live="polite"`, `aria-labels`, and `prefers-reduced-motion` support.
7. Show the honest privacy line near controls: "Hum aapki awaaz save nahi karte (live audio processed via Gemini)."
8. Do NOT install LiveKit, GSAP, Tremor, or any 3D/WebGL/particle libraries.
```

---

## 4. Page & Feature Plan: Accepted vs. Rejected (Code-Verified)

### Accepted Patient & Public Upgrades
- **`not-found.tsx`, `error.tsx` & Offline Banner (Currently Missing):** Add custom 404 (`"Yeh page nahi mila"`), runtime `error.tsx` Client Component fallback using a build-time/static clinic phone (`NEXT_PUBLIC_CLINIC_PHONE`), and an offline banner combining `navigator.onLine === false` with `BackendStatusProvider` (`status === 'unavailable'`).
- **Voice Studio (`/assistant`) Enhancements:** Inline `confirming` card following the 5-rule safety spec above, `AnalyserNode` playback reactivity from `pcm-playback.ts` (via mutable refs + `useReducedMotion()`), instant barge-in `listening` snap, `thinking` sweep, inline `error/reconnect` typed continuation right inside `/assistant`, clickable slot pills in chat, `aria-live="polite"` + Approve focus, in-memory PCM `"Repeat"` replay (zero `localStorage` transcript storage), visible Hinglish/English toggle, and `"Hum aapki awaaz save nahi karte · Live via Google Gemini"`.
- **Voice-Error Fallback Banner on `/book`:** When arriving from a voice failure (`/book?from=voice_error`), show *"Awaaz kaam nahi kar rahi — yahan type karein."*
- **Doctor Directory Deep-Links (`/doctors`, `/doctors/[doctorId]`):** Show real next-available slot (`"Today · 4:30 PM"`) and deep-link straight into `/assistant` or `/book` with `doctorId` + `slotStart` prefilled.
- **Post-Booking Print & Share (`/my/appointments/[id]`):** Add `@media print` receipt styling, `.ics` calendar file download, WhatsApp share (`wa.me/?text=...`), and 4-hour reschedule cutoff indicator.
- **Seed Script (`npm run seed`) + "5-minute demo" README guide:** Populate 3 doctors, realistic patients, appointments, and analytics records so `/staff` and `/staff/analytics` showcase rich data immediately.

### Accepted Staff & Admin Upgrades
- **`/staff` Today Command Center (Upgrade Existing `StaffToday`):** Organize into **Next 60 min (Arriving)**, **Waiting (Checked-in)**, and **Later Today** + 4 top KPIs + one-tap `Mark arrived` (keep `No-show` gated/confirmed since it is terminal in `clinic-service.ts`).
- **`/staff/appointments` Calendar & List Polish (Upgrade Existing `StaffCalendar`):** Add live IST "now" line, shaded non-working/break hours, click-empty-slot to open `/staff/appointments/new` prefilled, and CSV export on the `list` view.
- **`/staff/clinical` 2-Pane Doctor View (Upgrade Existing `DoctorDay`):** Master-detail split showing waiting queue + approved patient intake + prior visits with that doctor.
- **`/staff/analytics` Chart Upgrade (Upgrade Existing `StaffAnalytics`):** Replace CSS bars with `shadcn/ui` Charts (`Recharts v3`), add **Voice vs Typed vs Walk-in** + **Time-to-Book p50/p95** + **Voice Drop-off Funnel** (backed first by privacy-safe backend milestone telemetry `{ draftId, step, ts }`—no transcripts—beyond today's `voice_started`/`booking_reviewed`/`booking_confirmed`), and add a **plain-language summary sentence above each chart**.
- **Printable Desk QR Poster (Tab inside `/staff/settings`):** Printable A4 poster with clinic phone, hours, and QR codes for `/` and `/assistant`.

### Rejected Ideas & Exact Reasons
| Rejected Suggestion | Why Rejected (Verified Against Codebase) |
|---|---|
| **Build `/my/appointments` from scratch (A6)** | **Already exists** at `src/app/my/appointments/page.tsx` (`PatientPortal appointmentsOnly`). Upgrade with `.ics`/WhatsApp share instead of rebuilding. |
| **Voice creates a `request` before `appointment` / raw transcript on `/staff/requests` & `/my/requests/[id]` (A8, B4)** | **Wrong domain model & privacy violation.** Voice booking edits a live `BookingDraft` and saves an `Appointment` directly; `/staff/requests` is for post-visit support tickets, and Veya explicitly forbids storing raw transcripts. |
| **Reschedule creates a new appointment instead of updating history (A7)** | `clinic-service.ts` already appends `previous_slot` + `reschedule` to `appointment.history` atomically while preserving the patient's bookmarkable ID and reference. |
| **Unauthenticated public `/confirm/[token]` URL (A9)** | Security/privacy risk (forwarded links & messaging link-preview crawlers prefetch unauthenticated URLs). Authenticated `/my/appointments/[id]` + WhatsApp text share + `.ics` + `@media print` achieves the exact shareable goal safely. |
| **Reduce 5 staff roles to 3 (`Patient`, `Receptionist`, `Admin`) (C1)** | **Regression.** Veya already enforces 5 distinct roles (`reception`, `clinical`, `billing`, `records`, `manager`) where `manager` cannot read clinical concerns (`appointmentView`). Collapsing to 3 roles breaks clinical privacy isolation. |
| **One-tap `No-show` with zero confirmation (B1)** | `no_show` is a terminal status transition in `clinic-service.ts`; accidental taps on a busy reception screen cannot be undone unless the state machine allows reversal. Keep `Mark arrived` one-tap, confirm `No-show`. |
| **Drag-to-reschedule on calendar & Bulk "mark completed" on appointments table (B2, B3)** | Drag-and-drop is brittle on mobile/keyboard and high effort; click-to-book + detail drawer is safer. Bulk-completing appointments falsifies attendance analytics. |
| **New admin pages `/staff/ops`, `/staff/onboarding`, `/staff/audit`, `/staff/waitlist` + Outbox reminders (B6, B9, B11, B12, C3)** | Premature scope creep. `DEFAULT_CLINIC` + `npm run seed` replaces an onboarding wizard; `/staff/analytics/records` already exposes workflow events; waitlist/outbox belongs after Phase 2 DB split and real SMS/WhatsApp integration. |
| **Hinglish-only with no English option (C7)** | Clinic is configured in Bengaluru serving both English and Hindi/Hinglish speakers (`conversationInstruction` already supports switching). Keep a simple 2-option `Hinglish | English` toggle. |
| **Scope-cut items (D): Prescriptions, video calls, AI symptom checker, payments, multi-tenant, 3D/WebGL, full i18n** | **Agreed — keep rejected.** Out of scope and/or clinical liability. |
