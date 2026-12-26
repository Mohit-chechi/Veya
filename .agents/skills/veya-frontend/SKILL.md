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

Read only the relevant sections of:
1. [VEYA_BUILD_SPEC.md](../../../VEYA_BUILD_SPEC.md) — authoritative V1/V2/V3 scope, routes, RBAC, and safety gates.
2. [DESIGN.md](../../../DESIGN.md) — active **Veya Luminous Clinical Blue** system locked from `docs/design-references/`.
3. [MASTER_WORK_PLAN.md](../../../docs/MASTER_WORK_PLAN.md) — technical debt & cleanup checklist.

## Stack & Design Rules

1. **Existing Stack Only:** Next.js `16.5`, React `19.3`, Tailwind CSS v4 (`frontend/src/app/globals.css`), `shadcn/ui` (`components.json`), `radix-ui`, `lucide-react`, `recharts`, and `motion/react` (`motion@^15.0.2`).
2. **Forbidden Libraries:** Do **NOT** install LiveKit (`@livekit/components-react`), GSAP (`ScrambleTextPlugin`), Tremor (`@tremor/react`), `assistant-ui`, `cult-ui`, `Aceternity`, `8bitcn`, `shadcn.io` Pro blocks, or heavy 3D/WebGL packages **except** strictly lazy-loaded `three`, `@react-three/fiber`, and `@react-three/drei` scoped exclusively to `/body-guide` and `/my/body-map` (with non-3D accessible list fallback, `prefers-reduced-motion` guard, and WebGL fallback).
3. **Visual System (`DESIGN.md` — Veya Three-Surface Luminous System):**
   - **Unified brand accent, THREE distinct surface identities** — do **not** flatten all three into one generic blue theme!
   - **Public (`/`–`/verify`, APPROVED):** Follow `reference-a-public-landing.jpg` — **blue, lavender, and coral** storytelling (white nav, blue/coral/lavender hero gradient, `#EFF6FF` ice-blue panels, rounded white doctor/service cards, `#0B1220` navy footer). Zero fake metrics or ratings.
   - **Patient (`/my/*`, APPROVED):** Follow `reference-b-patient-dashboard.png` — **mint, ice blue, and white** with Royal Blue `#2563EB` accents (`#EFF6FF` + `#F2FAF7` / `#EBFBF4` airy wash, compact sidebar, centered educational SVG body outline, 4 flanking white cards showing real data or honest empty states, `112` notice). Do not copy coral/lavender marketing gradients here.
   - **Staff (`/staff/*`, APPROVED layout + `#2563EB`):** Follow `reference-c-staff-workspace.jpg` layout (`MediCore` grouped sidebar, pill tabs, 4 tabular KPI cards, horizontal lifecycle tracker, dense queue table) on **professional operational neutral surfaces** (`#F4F6F8` / `#FFFFFF`) with **restrained** Royal Blue `#2563EB` accents (no `MediCore` teal/lime, no decorative gradients, no mint wash behind tables).
   - **Core Tokens:** Royal Blue `#2563EB` (`#1D4ED8` hover), Slate Ink `#0F172A` / `#475569` / `#64748B`, Border `#E2E8F0`, Emerald `#059669`/`#ECFDF5` (confirmed), Amber `#B45309`/`#FFFBEB` (waiting/advisory), Red `#B91C1C`/`#FEF2F2` (error/urgent).
   - **Typography:** `Plus Jakarta Sans` (headings) + `Inter` (body/UI) + `JetBrains Mono` (references/IDs) with `tabular-nums`. Always design **loading**, **empty**, **error** (with clinic phone), and **offline** states.
   - *(Retired themes must NOT be reintroduced: Warm Ivory/Teal, Magic UI clutter, and Porcelain Gallery & Obsidian — preserved on branch `checkpoint/pre-veya-v1-migration`.)*

## Voice & Safety Hard Rules (`/assistant`, `/book`, `/help`)

1. **Single Audio Pipeline:** All mic capture lives in `use-clinic-voice.ts` (`PcmConversionManager` + `AudioWorklet` + `PcmPlayback`). Never call `navigator.mediaDevices.getUserMedia()` in UI components. Delete `request-dictation.ts` so `/help` uses the same pipeline.
2. **No 60fps React Re-Renders:** Audio reactivity (mic input and `PcmPlayback` output) must read from **mutable refs** inside a `<canvas>` `requestAnimationFrame` loop—never `setState` per audio frame. Guard JS `rAF` loops with Motion's `useReducedMotion()`.
3. **Booking Confirmation Safety (5 Rules):**
   - Bind confirmation token to exact `BookingDraft.version`.
   - Render/read authoritative server strings only (patient, doctor, date, time, fee, approved note).
   - Invalidate previous review token immediately on any draft edit.
   - Disable barge-in / gate outbound mic chunks during readback; commit only via Approve button (`role="dialog"`, focus moved to Approve, `aria-live="polite"`) or tightened explicit phrase (never bare `"yes"` / `"haan"`).
   - Disarm on expiry (~30s silence / 10m token), interruption, or failure; show success **only** after server confirmation.
4. **Zero Client Transcript Storage:** Never write conversation turns or audio to `localStorage`, `sessionStorage`, or `indexedDB`. Ephemeral in-memory last-TTS PCM replay for `"Repeat"` is allowed and must clear on call end/unmount.
5. **Bilingual Privacy Notice:** Keep `"Hum aapki awaaz save nahi karte · Live voice via Google Gemini"` visibly rendered.
6. **Client Error Boundaries:** `error.tsx` must stay a Client Component using `NEXT_PUBLIC_CLINIC_PHONE` (matching clinic config, not a mismatched hardcoded number).

## Verification Checklist After Any Edit

1. `npm --prefix frontend run typecheck` (exit `0`)
2. `npm --prefix frontend run lint` (0 errors; do not introduce warnings or single-line minified JSX)
3. `npm --prefix frontend run build` (exit `0`)
4. Visually inspect desktop (`1440px`), tablet (`768px`), and mobile (`390px` / `320px`) with zero horizontal overflow and clean keyboard focus.
