# Veya — Design System (`DESIGN.md`)

**Active Target System:** **Veya Three-Surface Luminous System** — unified by **Royal Blue (`#2563EB`)** as the common brand accent, while **deliberately preserving three distinct visual surface identities**. Do **not** flatten Public, Patient, and Staff into one generic blue theme.

> **Migration Status:** Design review **COMPLETE** — **Reference A**, **Reference B**, and **Reference C (layout + `#2563EB` accent)** are all **APPROVED**. `frontend/src/app/globals.css` stays untouched during V1.1 cleanup and will be migrated in V1.2.

*(Retired themes — do NOT reintroduce: Warm Ivory `#F6F4EF` / Muted Teal `#0F5C4D`, stale Magic UI Bright Blue, and **Porcelain Gallery & Obsidian** `#FDFCFC` / `#0B0B0C` / `#0D0C0B` preserved on branch `checkpoint/pre-veya-v1-migration`, commit `3f9355b`.)*

---

## Saved Visual References & Approval Status (`docs/design-references/`)

| Surface | Reference File | Status | Surface Identity & Adaptation Rule |
|---|---|---|---|
| **Public Site (`/`, `/services`, `/body-guide`, `/doctors`, `/clinic`, `/book`, `/help`, `/privacy`, `/verify`)** | [reference-a-public-landing.jpg](docs/design-references/reference-a-public-landing.jpg) | **APPROVED** | **Blue, lavender & coral** — crisp white nav, expressive blue/coral/lavender hero gradient, `#EFF6FF` ice-blue section panels, rounded white doctor & service cards, split booking panel, `#0B1220` deep navy footer. **Strip fake stats (`96%`, `144 reviews`, `120+ ICU`, `<5 min`, `24/7`).** |
| **Patient Portal (`/my/*`)** | [reference-b-patient-dashboard.png](docs/design-references/reference-b-patient-dashboard.png) | **APPROVED** | **Mint, ice blue & white, with Royal Blue accents** — Stitch-generated (`projects/10448509356542877508/screens/87f8dd90777345eeb0875fd7f1a73d84`): airy mint/ice-blue wash, compact sidebar, centered minimalist educational SVG body figure with intake tag pins, 4 flanking rounded white cards (real V1 data + honest `"Not recorded"` state), visit timeline, and calm `112` emergency box. **Code fixes in V1.3:** no wrapping ref ID pills, no truncated timeline IDs, soft amber (not rose) for `"Waiting for clinic"`, accessible inline SVG mapped to 13 `bodyAreas`. |
| **Staff & Clinical Workspace (`/staff/*`)** | [reference-c-staff-workspace.jpg](docs/design-references/reference-c-staff-workspace.jpg) | **APPROVED** *(layout + `#2563EB` accent)* | **Professional operational neutrals with restrained Royal Blue accents** — `MediCore` layout & density (grouped left sidebar, rounded white inner workspace frame, segmented pill tabs, 4 tabular KPI cards, horizontal lifecycle step tracker, filterable queue table). Re-skinned from `MediCore` teal/lime to restrained `#2563EB` accents only — **no** lavender/coral gradients and **no** decorative mint wash behind tables. |
| **Voice Studio (`/assistant`)** | Shared brand tokens | Aligned to surface | High-contrast calm surface (`>=16px` body), `VoiceOrb` canvas sphere driven by mutable refs + `useReducedMotion()`, 5-rule inline `confirming` dialog, honest bilingual privacy notice (`"Hum aapki awaaz save nahi karte · Live voice via Google Gemini"`). |

---

## Surface-Specific & Shared Design Tokens (Target for V1.2 `globals.css`)

### Shared Brand Core (Common Across All 3 Surfaces)
- **Brand Primary Accent:** `#2563EB` (Royal Blue) | **Hover:** `#1D4ED8` | **Soft Focus/Tint:** `#EFF6FF` / `#DBEAFE`
- **Primary Ink:** `#0F172A` | **Secondary Ink:** `#475569` | **Meta Ink:** `#64748B`
- **Hairline Border:** `#E2E8F0` | **Control Border:** `#CBD5E1`
- **Semantic Status Tokens (strictly for status, never decoration):**
  - Confirmed / Verified: `#059669` text on `#ECFDF5`
  - Waiting / Pending / `112` Advisory: `#B45309` text on `#FFFBEB`
  - Urgent / Error / Cancelled / Destructive: `#B91C1C` text on `#FEF2F2`
  - Neutral / Completed: `#475569` text on `#F1F5F9`

### Distinct Surface Palettes (MUST Stay Separated)
- **Public Surface (`data-surface="public"`):**
  - **Identity:** Expressive **blue, lavender, and coral** storytelling
  - **Canvas:** `#F8FAFC` / `#FFFFFF` white cards | **Section Panel:** `#EFF6FF` (ice blue)
  - **Hero & Feature Gradient (public hero & selective CTA/emergency panels ONLY):** `linear-gradient(125deg, #2F76E8 0%, #6FA3F7 38%, #E5A0AE 68%, #A8A9F2 100%)`
  - **Secondary Accents:** Sky `#0EA5E9`, Coral rose accent `#E5A0AE`, Soft lavender accent `#A8A9F2`
  - **Footer Surface:** `#0B1220` (deep navy slate, `#F8FAFC` ink, `#94A3B8` muted)
- **Patient Surface (`data-surface="patient"`):**
  - **Identity:** Calm, personal **mint, ice blue, and white** with Royal Blue `#2563EB` accents
  - **Canvas Wash:** Soft blend of `#EFF6FF` (ice blue), `#EBFBF4` / `#F2FAF7` (mint), and `#FFFFFF`
  - **Floating Cards:** Pure `#FFFFFF` with `1px solid #E2E8F0` and `0 10px 30px rgba(15, 23, 42, 0.05)`
  - **Body Guide Accent:** Crisp translucent mint/sky SVG outline with `#2563EB` selected intake pin (educational only; no coral/lavender marketing hero wash)
- **Staff & Clinical Surface (`data-surface="staff"`):**
  - **Identity:** **Professional operational neutral surfaces** with **restrained** Royal Blue `#2563EB` accents
  - **Outer Shell:** `#F4F6F8` | **Inner Workspace Panel:** `#FFFFFF` (`1px solid #E2E8F0`)
  - **Accent Restraint:** Royal Blue `#2563EB` used sparingly for primary buttons, active sidebar indicator, focus rings, and lifecycle progress — keep table rows, KPI cards, and headers clean white/neutral slate with semantic status pills only.

### Typography (`next/font/google`)
- **Headings / Display:** `Plus Jakarta Sans` (`500`–`700`, `-0.02em` tracking)
- **Body & UI Controls:** `Inter` (`400`–`600`)
- **Booking References, IDs & Codes:** `JetBrains Mono` (`tabular-nums`)
- Always apply `font-variant-numeric: tabular-nums` to dates, times, fees, KPI counts, and references.

### Radii & Elevation
- **Hero & major section panels:** `24px` (`1.5rem`)
- **Cards:** `18px`–`20px` + `1px solid #E2E8F0` + `0 10px 30px rgba(15, 23, 42, 0.05)`
- **Staff workspace panels & tables:** `12px`–`16px` crisp hairline borders, minimal shadows for dense scannability
- **Buttons, inputs & controls:** `10px`–`12px` (`9999px` pill for primary CTAs, nav pills, and status badges)
- **Focus ring:** `2px solid #2563EB`, `outline-offset: 2px`

---

## Media, Accessibility & Honesty Rules
- Demo images in `frontend/public/images/` (`hero-voice.jpg`, `clinic-space.jpg`, `doctor-meera.jpg`, `doctor-arjun.jpg`, `doctor-naina.jpg`) are **fictional demo assets** while `clinic.demo === true`. Replace with clinic-owned photos or `doctor.initials` before any real pilot.
- Body figures (`/body-guide` in V1, `/my/body-map` in V2) may use a strictly **lazy-loaded** interactive 3D anatomy viewer (`three` + `@react-three/fiber` + `@react-three/drei` with a verified CC-BY/CC0 anatomical GLB and attribution), **only on `/body-guide` and `/my/body-map`**, with a lightweight **accessible non-3D keyboard + text-list alternative**, WebGL fallback, reduced-motion support, and explicit label *"Not a medical scan or diagnosis"*. All other routes remain zero-3D.
- Icons: `lucide-react` only (no emoji UI icons). Charts: `recharts` with tabular fallback and plain-language summary sentence.
