# Veya Clinic Platform — Project Rules

Workspace rules here complement `.agents/skills/veya-frontend/SKILL.md`, `DESIGN.md`, and `VEYA_BUILD_SPEC.md` (which hold full detail — do not duplicate them).

## Authoritative Sources
- Scope, routes, RBAC & safety gates: `VEYA_BUILD_SPEC.md`
- Visual system & approved references (A, B, C): `DESIGN.md` (`docs/design-references/`)
- Live CSS tokens: `frontend/src/app/globals.css` (plus `frontend/src/components/cura/*.css`)
- Frontend implementation & voice-safety rules: `.agents/skills/veya-frontend/SKILL.md`
- Next.js version notes: `frontend/AGENTS.md`
- Phased project state (when using GSD Core): `.planning/` (never duplicate state elsewhere)

## Surface Modes (Same `#2563EB` Brand Accent, Three Distinct Surfaces)
- **Public (`/`–`/verify`)** → **Persuade** (`data-surface="public"`, Reference A: blue/lavender/coral storytelling)
- **Patient (`/my/*`)** → **Operate / Read** (`data-surface="patient"`, Reference B: mint/ice-blue/white, body SVG)
- **Staff (`/staff/*`)** → **Triage / Operate** (`data-surface="staff"`, Reference C: operational neutrals, restrained `#2563EB`)
- **Settings / Auth / Forms** → **Configure** (calm grouped forms, clear validation)

## Stack Constraints
- Use the existing stack only: Next.js 16.5, React 19.3, Tailwind v4, `shadcn/ui`, `radix-ui`, `lucide-react`, `recharts`, `motion/react`.
- Forbidden libs: LiveKit, GSAP, Tremor, `assistant-ui`, `cult-ui`, `Aceternity`, `8bitcn`, and heavy 3D/WebGL **except** strictly lazy-loaded `three`, `@react-three/fiber`, and `@react-three/drei` on `/body-guide` and `/my/body-map` only (with accessible non-3D fallback, `prefers-reduced-motion` support, and WebGL error fallback).
- Keep UI redesign commits separate from backend/logic commits.

## Three-Layer Verification Commands
1. **Static:** `npm run typecheck`, `npm run lint`, `npm run build`, `node scripts/ui-gate.mjs`
2. **Functional & a11y:** `npm test` and `npm run test:e2e` (`frontend/e2e/veya.spec.ts`)
3. **Visual:** `browser` subagent at `1440x900`, `1280x800`, `768x1024`, `390x844` (plus `frontend/src/scripts/test-curaai-browser.mjs` when applicable)

## Backend-First Gate
- For substantial new full-stack features, finish and verify backend work first, then ask before starting full frontend implementation unless explicitly instructed otherwise.
