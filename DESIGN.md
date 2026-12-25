# Veya — Design System (`DESIGN.md`)

**Active Theme:** **Porcelain Gallery & Obsidian** — inspired directly by **ElevenLabs** (`elevenlabs.io` & `elevenlabs.io/agents`), paired with **Cartesia** (warm voice-orb presence), **Hume AI** (espresso-obsidian dark voice studio), **Sesame** (editorial portrait & clinic photography), and **LiveKit** (razor-thin dark chrome).

*(Function | Ezra centered terracotta layout was intentionally skipped per user direction. Previous warm-ivory/muted-teal and electric-blue Magic UI themes are retired.)*

## Tokens (`frontend/src/app/globals.css`)
- **Canvas:** `#FDFCFC` (warm porcelain) | **Card:** `#FFFFFF` | **Stone Surface:** `#F4F3F0`
- **Primary Ink:** `#0B0B0C` (obsidian) | **Muted Ink:** `#5C5B57` | **Meta Ink:** `#787771`
- **Primary Action:** `#0B0B0C` pill (`#27272A` hover, `#FFFFFF` ink) | **Hairline Border:** `#E8E7E2` | **Input:** `#D5D3CC`
- **Dark Cinema Stage (`/assistant`, Closing CTA, Staff Sidebar):** `#0D0C0B` espresso-obsidian (`#171614` elevated, `#282623` border, `#F5F4F0` ink, `#A3A09A` muted, `#F2E6D7` champagne highlight)
- **Typography:** `Space Grotesk` (display `400`–`500`) + `Inter` (body/UI) + `JetBrains Mono` (times/refs) via `next/font/google`.

## Signature Components & Media
- **`VoiceOrb` (`frontend/src/components/ui/voice-orb.tsx`):** Procedural grainy radial-light `<canvas>` sphere driven by mutable audio refs + `useReducedMotion()` (`amber`, `iris`, `espresso`, `sage`, `pearl`). Zero 60fps React re-renders, zero duplicate `getUserMedia`.
- **Editorial Photography (`frontend/public/images/`):**
  - `hero-voice.jpg` (calm sunlit voice booking scene)
  - `clinic-space.jpg` (Indiranagar minimalist architectural clinic interior)
  - `doctor-meera.jpg`, `doctor-arjun.jpg`, `doctor-naina.jpg` (editorial doctor portraits on `#F2F1EC`)
- **Interactive Controls:** Official `shadcn/ui` `Accordion` (`radix-ui`), `Recharts` analytics charts, segmented 6-digit OTP input (`otp-01` pattern), and full-bleed photographic split sign-in (`login-04` pattern).
