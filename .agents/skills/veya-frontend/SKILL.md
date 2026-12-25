---
name: veya-frontend
description: >-
  Frontend design, component, voice-UI, and dashboard implementation rules for Veya
  (Next.js 16 App Router, React 19, Tailwind CSS v4, shadcn/ui, motion/react).
  Use whenever modifying or building pages in frontend/src/app or
  frontend/src/components/cura (patient pages, /assistant voice studio, /book,
  /my, /staff dashboard, analytics charts, or error/offline pages).
---

# Veya Frontend Implementation Skill

Use this skill for all frontend upgrades in `d:\veyaAi-project\frontend`. It combines anti-"AI slop" design discipline with Veya's clinical UX, voice safety, and React 19 / Tailwind v4 architecture rules.

## Required Context Before Editing

Read these two project guides first (only the relevant sections):
1. [Frontend UI Guide](../../../docs/FRONTEND_UI_GUIDE.md) — accepted/rejected libraries, voice states, safety rules, and page specs.
2. [Master Work Plan](../../../docs/MASTER_WORK_PLAN.md) — active frontend & AI UX tasks.

## Stack & Design Rules

1. **Existing Stack Only:** Next.js `16.5`, React `19.3`, Tailwind CSS v4 (`frontend/src/app/globals.css`), `shadcn/ui` (`components.json`), `radix-ui`, `lucide-react`, and already-installed `motion/react` (`motion@^15.0.2`).
2. **Approved Additions Only:**
   - **Dashboard charts:** Official `shadcn/ui` Charts (`npx shadcn@latest add chart` using Recharts v3) wired to CSS variables in `globals.css`.
   - **Voice waveform:** Canvas-based `<Waveform data={...} />` / `ScrollingWaveform` pattern (e.g., from `ui.elevenlabs.io/docs/components/waveform`). **NEVER** use `MicrophoneWaveform` (duplicate `getUserMedia`).
   - **Prebuilt registry UI:** Downloaded Magic UI registry components (`frontend/src/components/ui/`: `bento-grid`, `blur-fade`, `border-beam`, `animated-shiny-text`, `dot-pattern`, `marquee`, `shimmer-button`, `animated-grid-pattern`) adapted to `motion/react` and `lucide-react`, plus selective `originui.com` primitives.
   - **Forbidden libraries:** Do **NOT** install LiveKit (`@livekit/components-react`), GSAP (`ScrambleTextPlugin`), Tremor (`@tremor/react`), `assistant-ui`, `cult-ui`, `Aceternity`, `8bitcn`, or any 3D/WebGL packages.
3. **Visual Tone (Bright Clinical Blue — see `DESIGN.md`):**
   - Patient/Staff pages: snow canvas (`#F8FAFC`), crisp white cards (`#FFFFFF`), midnight slate ink (`#0F172A`), muted ink (`#475569`), electric blue accent (`#2563EB`, hover `#1D4ED8`), sky accent (`#0EA5E9` / `#38BDF8`), soft blue (`#EFF6FF`). *(Retired warm-ivory `#F6F4EF` / muted-teal `#0F5C4D` palette must NOT be reintroduced.)*
   - Midnight navy sanctuary (`#0B1220`, `#142038` elevated, `#1E293B` border, `#BAE6FD` highlight) for `.conversation-studio` (`/assistant`), Staff Sidebar, and Home closing CTA.
   - Typography: `Plus Jakarta Sans` + `JetBrains Mono` (`>=16px` body in voice studio), generous breathing room, no glitch/scramble effects, and always show designed **empty**, **error** (with clinic phone), and **slow-network/offline** states.

## Voice & Safety Hard Rules (`/assistant`, `/book`, `/help`)

1. **Single Audio Pipeline:** All mic capture lives in `use-clinic-voice.ts` (`PcmConversionManager` + `AudioWorklet`). Never call `navigator.mediaDevices.getUserMedia()` in UI components.
2. **No 60fps React Re-Renders:** Audio reactivity (both mic input and `pcm-playback.ts` `AnalyserNode` output) must read from **mutable refs** inside a `<canvas>` `requestAnimationFrame` loop—never `setState` per audio frame.
3. **Reduced Motion in JS:** Always guard `<canvas>` `requestAnimationFrame` loops with Motion's `useReducedMotion()` (CSS `prefers-reduced-motion` does not pause JS `rAF`).
4. **Confirming State (5-Rule Safety Spec):**
   - Bind confirmation token to `draft.version`.
   - Disable barge-in / gate outbound mic chunks during review readback.
   - Display authoritative server strings (patient, doctor, date, time, fee), never AI paraphrase.
   - Commit only via the Approve button (`role="dialog"` / move keyboard focus to Approve + `aria-live="polite"`) or an explicit phrase (`"yes, confirm"` / `"haan, confirm karo"`—never bare `"haan"`).
   - On ~30s silence after readback, disarm and return to `listening`.
5. **Zero Client Transcript Storage:** Never write conversation turns or audio to `localStorage`, `sessionStorage`, or `indexedDB`. An in-memory last-TTS PCM replay buffer for `"Repeat"` is allowed and must clear on call end/unmount.
6. **Bilingual Privacy Notice:** Display `"Hum aapki awaaz save nahi karte · Live voice via Google Gemini"` visibly in `idle` and `listening` states.
7. **Client Error Boundaries:** `error.tsx` must be a Client Component using a static/`NEXT_PUBLIC_CLINIC_PHONE` fallback rather than async data fetching; pair `navigator.onLine === false` with `BackendStatusProvider`.

## Verification Checklist After Any Edit

Run these before marking frontend work done:
1. `npm --prefix frontend run typecheck` (must exit `0`)
2. `npm --prefix frontend run lint` (0 errors; do not introduce new warnings or minified single-line JSX)
3. `npm --prefix frontend run build` (must exit `0`)
4. Visually inspect both desktop (`1440px`) and mobile (`390px`) layouts when modifying UI screens, confirming no horizontal overflow and clean keyboard focus.
