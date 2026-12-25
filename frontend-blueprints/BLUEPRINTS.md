# Veya Frontend Redesign â€” Complete Page Blueprints

**New Theme Direction:** **Bright Clinical Blue** (Crisp Snow `#F8FAFC` Â· Pure White `#FFFFFF` Â· Midnight Slate `#0F172A` Â· Electric Trust Blue `#2563EB` Â· Sky Accent `#0EA5E9` Â· Midnight Navy Sanctuary `#0B1220` for Voice Studio & Staff Sidebar).
**Rejected Theme:** Warm Ivory (`#F6F4EF`) + Muted Swamp Teal (`#0F5C4D`) â€” permanently retired.
**Typography:** `Plus Jakarta Sans` (Google Font via `next/font/google`, weights 400â€“800) + `JetBrains Mono` (references & times only).
**Real Downloaded Prebuilt Components (`frontend/src/components/ui/`):**
- From **Magic UI (`magicui.design/r/*.json`)**: `bento-grid.tsx`, `blur-fade.tsx`, `border-beam.tsx`, `animated-shiny-text.tsx`, `dot-pattern.tsx`, `marquee.tsx`, `shimmer-button.tsx`, `animated-grid-pattern.tsx`
- Existing **shadcn/ui**: `button.tsx`, `card.tsx`, `badge.tsx`, `skeleton.tsx`, `separator.tsx`, `collapsible.tsx`

## Page Blueprint Index
| # | File | Routes Covered |
| --- | --- | --- |
| 01 | [01-HOME.md](./01-HOME.md) | `/` |
| 02 | [02-ASSISTANT.md](./02-ASSISTANT.md) | `/assistant` |
| 03 | [03-BOOK.md](./03-BOOK.md) | `/book` |
| 04 | [04-DOCTORS.md](./04-DOCTORS.md) | `/doctors`, `/doctors/[doctorId]` |
| 05 | [05-CLINIC-AND-PRIVACY.md](./05-CLINIC-AND-PRIVACY.md) | `/clinic`, `/privacy` |
| 06 | [06-VERIFY-AND-STAFF-SIGNIN.md](./06-VERIFY-AND-STAFF-SIGNIN.md) | `/verify`, `/staff/sign-in` |
| 07 | [07-HELP.md](./07-HELP.md) | `/help` |
| 08 | [08-PATIENT-PORTAL.md](./08-PATIENT-PORTAL.md) | `/my`, `/my/appointments`, `/my/appointments/[id]`, `/my/requests`, `/my/requests/[id]` |
| 09 | [09-STAFF-TODAY-AND-CALENDAR.md](./09-STAFF-TODAY-AND-CALENDAR.md) | `/staff`, `/staff/appointments`, `/staff/appointments/new`, `/staff/appointments/[id]` |
| 10 | [10-STAFF-REQUESTS-CLINICAL-PATIENTS.md](./10-STAFF-REQUESTS-CLINICAL-PATIENTS.md) | `/staff/requests`, `/staff/requests/[id]`, `/staff/clinical`, `/staff/patients`, `/staff/patients/[id]` |
| 11 | [11-STAFF-ANALYTICS-AND-SETTINGS.md](./11-STAFF-ANALYTICS-AND-SETTINGS.md) | `/staff/analytics`, `/staff/analytics/records`, `/staff/settings` |
| 12 | [12-ERROR-AND-NOT-FOUND.md](./12-ERROR-AND-NOT-FOUND.md) | `not-found.tsx`, `error.tsx`, offline banner |

---

# Blueprint 01 â€” Home Page (`/`)

## Goal & Audience
Convert first-time patients immediately into either a **live voice booking (`/assistant`)** or a **manual calendar booking (`/book`)**, establish modern medical trust in under 3 seconds, and showcase real clinic doctors and hours.

## Layout Architecture (Top â†’ Bottom)
1. **Split SaaS Hero over `DotPattern` (Magic UI)**
   - Left column:
     - Pill badge with Magic UI `AnimatedShinyText`: `"Live voice booking Â· Hindi, Hinglish & English"`
     - High-contrast display headline (`Plus Jakarta Sans`, 700, `#0F172A`): `"Healthcare booking, effortlessly modern."` with `"effortlessly modern."` in crisp blue (`#2563EB`)
     - Concise 2-line plain-language lead (`#475569`, 17px)
     - Primary CTA: Magic UI `ShimmerButton` (`#2563EB` blue pill) â†’ `/assistant`
     - Secondary CTA: Crisp outline button â†’ `/book`
     - Trust row (3 items with Lucide icons: Same live calendar Â· Zero saved audio Â· Instant confirmation)
   - Right column:
     - Elevated **Interactive Voice Booking Card** wrapped in Magic UI **`BorderBeam`** (`colorFrom="#2563EB"`, `colorTo="#38BDF8"`)
     - Top header bar in deep midnight navy (`#0B1220`)
     - Live-switching `Ask` / `Choose` / `Review` interactive state tabs powered by `motion/react` `AnimatePresence`
     - Bottom CTA linking straight to `/assistant`
2. **Smooth Clinic Capabilities `Marquee` (Magic UI)**
   - Pause-on-hover horizontal ticker showcasing real live specialties, supported languages, and instant booking features â€” zero fake ratings or testimonials.
3. **Care Team Directory Band**
   - Clean `#F8FAFC` / `#FFFFFF` separation with live `clinic.doctors` cards (initials badge in vibrant cobalt/sky/indigo tints, specialty pill, transparent starting fee in `tabular-nums`, hover lift + profile link).
4. **Magic UI `BentoGrid` â€” "Before & After Your Visit"**
   - 4 asymmetric `BentoCard` items using real Magic UI component code (`@/components/ui/bento-grid`):
     - `Voice Booking` (col-span-2) â†’ `/assistant`
     - `Your Visits` (col-span-1) â†’ `/my/appointments`
     - `Track Requests` (col-span-1) â†’ `/my/requests`
     - `Raise a Request` (col-span-2) â†’ `/help`
   - Subtle cobalt/sky geometric mini-UI backgrounds inside each card.
5. **Plan Your Visit + Accordion FAQ**
   - 2-column split: left card with real address, hours, reception phone; right column with crisp accessible `<details>` FAQ items.
6. **Midnight Navy Closing CTA Band (`#0B1220`)**
   - Wrapped with subtle `AnimatedGridPattern` (Magic UI) opacity overlay and dual bright CTAs.

## Prebuilt Components Used
`DotPattern`, `AnimatedShinyText`, `ShimmerButton`, `BorderBeam`, `Marquee`, `BentoGrid` + `BentoCard`, `BlurFade`, `AnimatedGridPattern` (all downloaded from `magicui.design/r/*.json`).

## Responsive Rules
- `1440px`: Asymmetric 1.08fr / 0.92fr hero, 3-col BentoGrid.
- `1024px`: Slightly tightened gaps, 2-col doctor grid.
- `768px` / `390px` / `320px`: Single-column hero, stacked full-width CTAs, 1-col BentoGrid, zero horizontal overflow.

---

# Blueprint 02 â€” Voice Booking Studio (`/assistant`)

## Goal & Audience
Let patients book a real clinic appointment naturally by speaking in **Hindi, Hinglish, or English** (or typing), while watching the structured booking draft fill in live on the right.

## Visual Direction
- Paired **Midnight Navy Sanctuary (`#0B1220`)** voice card (with subtle blue `BorderBeam` active halo) next to a **Pure White (`#FFFFFF`)** structured 4-step form + live sticky summary card on `#F8FAFC` snow canvas.
- Crisp sky-blue (`#38BDF8`) & electric-blue (`#2563EB`) DPR-aware `<canvas>` waveform â€” **NO** muddy green, **NO** 60fps React re-renders.

## Layout & UX Spec
- **Left Column (`Voice Studio`):**
  - Mode switcher: `Appointment` (`/assistant`) vs `Service & tickets` (`/help`).
  - Status header + animated dot badge (`Ready` / `Voice connected`).
  - Live `<canvas>` waveform guarded in JS by `useReducedMotion()`.
  - Prominent `aria-live="polite"` Hinglish/English status headline.
  - Primary pill CTA (`Start talking` / `End conversation`) + `Pause mic`.
  - Live collected-memory pills (`Patient`, `Doctor`, `Date & time`) turning crisp sky-blue when filled.
  - Quick example prompt chips when idle.
  - Scrollable `>=16px` transcript (`motion/react` turn entrances) + `Copy chat` helper.
  - Typed input composer + honest bilingual privacy line: `"Hum aapki awaaz save nahi karte Â· Live voice via Google Gemini"`.
  - Inline error alert with direct link to `/book?from=voice_error`.
- **Right Column (`4-Step Guided Draft` + `Summary`):**
  - Numbered stepper (`1 Patient`, `2 Visit & doctor`, `3 Date & time`, `4 Review`).
  - Real `VisitType` cards, doctor `<select>`, date pills, live time slots, guest verification callout, optional patient note + body-area tags + explicit consent checkbox.
  - Sticky appointment summary card with live fee (`tabular-nums`) and `Review / Confirm` gate.

## Hard Safety Constraints
- Single `use-clinic-voice.ts` pipeline (zero `getUserMedia` in UI).
- Zero `localStorage`/`sessionStorage`/`indexedDB` transcript persistence.
- Authoritative server strings only during review/confirm.

---

# Blueprint 03 â€” Manual Booking Flow (`/book`)

## Goal & Audience
Fast, friction-free self-service appointment booking for patients who prefer clicking over speaking (and seamless fallback when arriving from `/book?from=voice_error`).

## Layout & Architecture
- **Page Header:** Breadcrumb back home, bold crisp heading `"Book an appointment."`, toggle button `"Use voice booking"` â†’ `/assistant`.
- **Conditional Banner:** If `?from=voice_error`, crisp amber info banner: `"Awaaz kaam nahi kar rahi â€” yahan type karein. All live clinic slots remain available below."`
- **2-Column Layout (`1.45fr` / `0.78fr`):**
  - **Left Card (`#FFFFFF`, hairline `#E2E8F0` border):**
    1. **Visit and doctor:** 2 interactive choice cards (`Consultation` vs `Follow-up`) with blue selected ring + doctor `<select>` + live fee/duration hint + profile link.
    2. **Choose a time:** Date picker + 5 quick date pills + live slot count + 4-col blue-selectable slot grid (`tabular-nums`) + empty-day `"Find next available day"` button.
    3. **Patient details:** Guest verification callout OR patient selector + expandable `"Add a new patient"` form + optional age + optional doctor note + body-area tags + consent checkbox.
  - **Right Sticky Card (`Your appointment`):** Real-time summary, published fee in crisp `24px` bold `tabular-nums`, inline review confirmation card, primary `#2563EB` `Review / Confirm appointment` CTA.
- **Mobile Sticky Action Bar (`<=740px`):** Shows chosen slot time + doctor + quick `Review / Confirm / Sign in` button respecting `env(safe-area-inset-bottom)`.

## Components & States
- Loading skeletons, slot-fetching status, `SLOT_UNAVAILABLE` error alert, emergency `112` pause banner, modal confirmation receipt dialog with booking reference + print button.

---

# Blueprint 04 â€” Care Team & Doctor Profiles (`/doctors`, `/doctors/[doctorId]`)

## Goal & Audience
Help patients compare doctors by specialty, experience, language, and published fees â€” then jump directly into booking with that doctor preselected.

## `/doctors` Blueprint
- **Header:** Blue badge `"Care team"`, headline `"Find the right doctor."`, concise lead.
- **Search Bar:** Prominent icon-prefixed live search input (`name`, `specialty`, `language`) with clear focus ring (`#2563EB`).
- **Doctor Card Grid / List:** Crisp white cards with electric-blue/indigo monogram seal, specialty pill badge (`#EFF6FF` / `#1D4ED8`), bio, qualifications, languages, transparent starting fee (`tabular-nums`), and profile action button.
- **Empty State:** Friendly zero-match message with link to `/assistant` (`"Get help choosing"`).

## `/doctors/[doctorId]` Blueprint
- **Back link:** `Care team`.
- **2-Column Profile Layout (`1.6fr` / `1fr`):**
  - Left: Large monogram seal, specialty pill, doctor name (`h1`), bio, facts bar (`qualifications`, `years' experience`, `languages`), `"What you can book for"` service list (Lucide `Stethoscope`), `"Before your visit"` instructions & clinic address.
  - Right Sticky Booking Card: Consultation & follow-up fees + durations (`tabular-nums`), timezone (`IST`), primary `"See available times"` â†’ `/book?doctor=...` and outline `"Book with voice"` â†’ `/assistant?doctor=...`.

---

# Blueprint 05 â€” Clinic Information & Privacy (`/clinic`, `/privacy`)

## `/clinic` Blueprint
- **Header:** `"Plan your visit."`
- **2-Card Balanced Grid:**
  - **Location card:** Blue icon badge (`MapPin`), clinic address, directions link (or honest fictional-demo note).
  - **Opening hours & reception card:** `Clock3` badge, hours label, reception phone (`tabular-nums`), email, and crisp notice box with emergency `112` guidance.

## `/privacy` Blueprint
- **Readable Single-Column Prose (`max-width: 68ch`):**
  - Clear H2 sections: *Using your voice*, *What the clinic keeps* (explicitly including `"Hum aapki awaaz save nahi karte"`), *Access and corrections*.
  - Highlighted trust summary card with `ShieldCheck` confirming zero raw audio / transcript storage and patient-approved intake only.
  - Action button to `/help`.

---

# Blueprint 06 â€” Verification & Staff Sign-In (`/verify`, `/staff/sign-in`)

## Visual Architecture
- Centered auth layout over subtle Magic UI `DotPattern` background on `#F8FAFC` snow canvas.
- Crisp white elevated card (`max-width: 480px`, `border-radius: 16px`, `1px solid #E2E8F0`, soft slate shadow) with `BorderBeam` accent ring when active.

## `/verify` (Patient OTP Flow)
- Blue shield icon tile, sentence-case eyebrow `"Patient verification"`, dynamic title (`Let's make sure it's you` â†’ `Check your email` â†’ `You're verified`).
- Email step with mail-icon input + primary blue `"Send verification code"` button.
- 6-digit OTP step with large `tabular-nums` monospace centered input (`letter-spacing: 0.35em`), demo-delivery amber callout when `challenge.demo`, resend countdown button, edit-email link.
- Clear privacy note about shared emails and caregiver authorization.

## `/staff/sign-in`
- Blue stethoscope tile, eyebrow `"Veya Clinic Â· Staff workspace"`, headline `"A good day of care starts here."`
- Standard email + password form with `autoComplete` hints and role-scoped access explanation.
- Clean demo credentials card shown ONLY when `demoAuth` is enabled.

---

# Blueprint 07 â€” Patient Support & Requests (`/help`)

## Goal & Audience
Let patients raise a tracked, properly routed support request (scheduling, billing, records, clinical callback, or complaint) via voice or structured form.

## Layout Architecture
- **Header:** Blue badge `"Patient support"`, bold heading `"Let's get it to the right people."`, concise lead.
- **2-Column Layout (`1.05fr` / `1fr`):**
  - **Left Column (when signed in):** Sticky Midnight Navy `BookingAssistant` (`mode="request"`) with sky-blue `<canvas>` waveform, honest privacy disclosure, and live voice-to-form sync.
  - **Main Form Card (`#FFFFFF`):**
    - Guests see clean verification gate card (`ShieldCheck` + `"Verify & continue"`).
    - Signed-in patients select linked visit (optional), patient profile, category, auto-routed owner badge (`#EFF6FF` / `#1D4ED8`), summary textarea + optional dictation toggle, desired outcome, billing amount (conditional), inline review card, and primary `#2563EB` `"Review / Confirm & submit request"` button.
  - **Right Sidebar Cards:** Clinician callback scope + safe hours/reception phone fallback (`NEXT_PUBLIC_CLINIC_PHONE`), emergency `112` notice, and link back to voice appointment booking.

---

# Blueprint 08 â€” Patient Portal (`/my`, `/my/appointments`, `/my/appointments/[id]`, `/my/requests`, `/my/requests/[id]`)

## Goal & Audience
Private, verified personal hub showing upcoming visits, past visits, support requests, replies, rescheduling, cancellation, and printable receipts.

## `/my` (Overview)
- Header with patient email + `"Verified via email OTP"` summary card and `Sign out` button.
- Crisp tab strip (`Overview` Â· `Appointments` Â· `Requests`) with electric-blue `#2563EB` active underline.
- 2-Column Hero Cards:
  - Left: **Next Visit Spotlight Card** (crisp sky-blue `#EFF6FF` surface with `#BFDBFE` border, doctor name, date/time `tabular-nums`, primary `"Manage appointment"`).
  - Right: **Aftercare Support Card** (open request count + link to `/help` + `112` safety note).
- Visit timeline list with crisp calendar date tiles (`#EFF6FF` / `#1D4ED8`), status pills, and direct row navigation.

## `/my/appointments/[appointmentId]`
- Detail grid: doctor header + date/time/address/fee (`tabular-nums`), approved intake note (if shared), chronological audit timeline.
- Action sidebar: `Reschedule appointment` (inline date + slot picker keeping original until save succeeds), `Cancel appointment` (cutoff notice + explicit confirmation), `Print receipt` (`@media print` clean white layout), and `Get help with this visit`.

## `/my/requests` & `/my/requests/[requestId]`
- Filterable request rows showing category, reference, next action, and status badge.
- Detail view shows reviewed summary, message thread (public vs clearly tagged private staff notes), patient reply composer, reopen flow when resolved/completed, and full status timeline.

---

# Blueprint 09 â€” Staff Today & Shared Calendar (`/staff`, `/staff/appointments`, `/staff/appointments/new`, `/staff/appointments/[id]`)

## Visual Architecture
- Persistent **Midnight Navy Sidebar (`#0B1220`)** with electric-blue `#2563EB` active nav highlight, role-scoped links, subtle amber pending-requests dot, and sign-out button.
- Crisp **Pure White Topbar (`#FFFFFF`)** showing live indicator, fictional-demo pill (when enabled), and `"Patient website"` link.
- Main canvas `#F8FAFC` with crisp white `#FFFFFF` operational tables & cards.

## `/staff` (Today Command Center)
- Top greeting + date + primary `"New booking"` button (reception only).
- 3 clickable KPI summary cards (`Visits today`, `Need an owner`, `Waiting for clinic`) with hover blue border + `tabular-nums`.
- 2-Column Workspace (`1.6fr` / `1fr`):
  - Left: **Today's appointments table** (`Time/Ref`, `Patient`, `Doctor/Visit`, `Source`, `Status`, one-tap **`Mark arrived`** for reception).
  - Right: **Next actions queue** showing open role-scoped requests.

## `/staff/appointments` (Shared Calendar)
- Toolbar: prev/next date controls, `Today`, `Day | Week | List` segmented switch, doctor filter.
- Filter bar: patient/ref search, status select, matching count, refresh.
- Day/Week grid with clean IST time rail, hairline hour/half-hour rules, doctor-colored left accent bars on event pills, and `role="dialog"` animated slide-over drawer (`AppointmentDetail`).
- `/staff/appointments/new` reuses `BookingPage` in `reception` mode with walk-in/future source selector.

---

# Blueprint 10 â€” Staff Requests, Clinical Day & Patients (`/staff/requests`, `/staff/requests/[id]`, `/staff/clinical`, `/staff/patients`, `/staff/patients/[id]`)

## `/staff/requests`
- Clean filter bar (`search`, permitted `category`, `status`, `owner` including `Unassigned` / `Assigned to me`).
- Crisp operational table showing reference/patient, category, status pill, owner + open age in hours, next action, and open link.

## `/staff/requests/[requestId]`
- Matches patient detail layout with role-gated controls: public reply vs **clearly amber-tagged private staff note**, next-action editor, status transitions (requiring real recorded outcome for `resolved`/`completed`), and `"Assign to me"` ownership control.

## `/staff/clinical` (Doctor's Day)
- Date picker + 2-column clinical split: assigned patient visit cards (showing **patient-approved intake only** + body-area pills) alongside waiting clinical callbacks.

## `/staff/patients` & `/staff/patients/[patientId]`
- Searchable table of permitted profiles with scoped visit + request timelines and `ReceptionGrant` card for receptionists to explicitly authorize verified portal access (identity + authorization checkboxes required).

---

# Blueprint 11 â€” Staff Analytics & Clinic Settings (`/staff/analytics`, `/staff/analytics/records`, `/staff/settings`)

## `/staff/analytics` (Manager Only)
- Filter bar: `From`, `To`, `Doctor`, quick `Last 7 days` / `Last 30 days` buttons.
- Crisp tab strip: `Appointments` Â· `Support` Â· `Assistant` with electric-blue `#2563EB` active underline.
- 4 clickable KPI cards (`tabular-nums`, hover blue border) drilling straight down to filtered lists.
- Crisp `#2563EB` horizontal bar charts with hover tooltips and expandable accessible `<details>` data tables.
- Single-hue **Cobalt/Blue Demand Heatmap** (`rgba(37, 99, 235, alpha)`) displaying exact IST weekday/hour counts without requiring hover.
- Explicit data-basis notices (no fake satisfaction scores, zero transcripts).

## `/staff/analytics/records`
- Clean drill-down audit event table with event type, timestamp, record ID, and reason â€” zero patient names or clinical notes.

## `/staff/settings`
- 3 structured white sections: *Clinic details*, *Doctors, hours & fees* (expandable per-doctor editors with day checkboxes & open/close times), and *Booking & help rules* (booking window, cancellation cutoff, response target, holidays, immediate-help text) + explicit privacy-default banner.

---

# Blueprint 12 â€” Error, 404 & Offline States (`not-found.tsx`, `error.tsx`, `OfflineBanner`)

## `not-found.tsx` (404)
- Centered crisp white card on `#F8FAFC` snow canvas over subtle `DotPattern`.
- Blue `Compass` icon tile, clean `"404"` pill, bold headline `"Yeh page nahi mila."`, short helpful description, primary blue `"Back to home"` + outline `"Book an appointment"`.

## `error.tsx` (Client Error Boundary)
- Centered card with red `AlertCircle` tile, clear recovery message, static/`NEXT_PUBLIC_CLINIC_PHONE` reception number + emergency `112` note, primary `"Try again"` (`reset()`) + outline `"Return home"`.

## Global `OfflineBanner`
- Slim full-width top bar (`#FEF2F2` / `#991B1B` / `#FECACA` border) combining `navigator.onLine === false` and `useBackendStatus().status === 'unavailable'` with one-click `Retry` action and non-wrapping icon layout on narrow mobile screens.

