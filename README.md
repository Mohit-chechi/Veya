# Veya — clinic appointments and support

The clinic application is **Veya**. Open `/book` for manual booking, `/assistant` for live voice and typed booking, `/help` for clinic requests, and `/my` for the verified patient profile. See [run/setup and verification](docs/CURAAI_IMPLEMENTATION.md) and the [product blueprint](docs/CURAAI_BLUEPRINT.md) for the underlying CuraAI-era clinic setup. The development history below covers the original CallSathi voice engine and personal-call records.

# CallSathi — Personal AI Call Assistant

CallSathi is a personal AI call receptionist designed to handle incoming voice calls. Callers speak naturally with an intelligent AI receptionist, while the user can review real-time transcripts, summaries, and audio recordings through an owner dashboard.

Development follows an incremental roadmap spanning from backend foundation to full mobile telephony integration.

---

## Current Status & Implemented Features

### Implemented Functionality
- **Backend Foundation (V0):**
  - Production Express HTTP application configured in TypeScript with strict type checking.
  - Security hardening via **Helmet** and strict origin enforcement via **CORS**.
  - Request body parsing with a strict **100 KB** payload limit.
  - Structured JSON logging using **Pino**, generating a server-side UUID returned in the `X-Request-Id` response header.
  - Zero leakage in logs: request bodies, authorization headers, cookies, and sensitive query strings are excluded.
  - Health endpoint at `GET /api/health` returning process availability, ISO timestamp, and uptime.
  - Centralized error handling returning standardized JSON payloads for `NOT_FOUND` (404), `INVALID_JSON` (400), `PAYLOAD_TOO_LARGE` (413), and `INTERNAL_SERVER_ERROR` (500) without exposing stack traces or filesystem paths.
  - Graceful shutdown handlers for `SIGTERM` and `SIGINT` with a 10-second force-termination timeout.
- **Gemini SDK & Configuration (V1 Checkpoint 1.1):**
  - Official Google Gen AI SDK (`@google/genai` v2.32+) installed.
  - Lazy configuration module (`src/config/ai.ts`): validates `GEMINI_API_KEY` and `GEMINI_LIVE_MODEL` on demand rather than at application startup.
  - Non-blocking architecture: the backend server and health check start and operate normally even before AI credentials are configured.
  - Reusable client factory (`src/services/ai/gemini-client.ts`): provides `createGeminiClient()` to return an initialized SDK client and configured model identifier.
- **Gemini Live Session Service & Diagnostic (V1 Checkpoint 1.2):**
  - Independent session service (`src/services/ai/gemini-live.service.ts`): provides `openGeminiLiveSession()` to connect to the Gemini Live API via WebSockets, configure audio output (`Modality.AUDIO`), and pass the CallSathi receptionist system instruction.
  - Distinguishes raw socket open from provider session readiness: waits for confirmed `setupComplete` from Gemini before resolving, with early failure rejection if the socket closes beforehand.
  - Robust timeouts and resource cleanup: 20s connection/setup timeout, 5s closure timeout, idempotent `close()`, and automatic teardown of late-completing connections.
  - Command-line diagnostic (`src/scripts/check-gemini-live.ts`): run via `npm run ai:check` to validate configuration, test live session establishment, cleanly disconnect, and report categorized errors without leaking credentials.
- **Spoken Receptionist Greeting & Audio Reception (V1 Checkpoint 1.3):**
  - Spoken turn initiation: sends text instruction turn (`sendTextTurn`) with `turnComplete: true` requesting CallSathi's receptionist greeting.
  - Live audio decoding & telemetry: inspects incoming `serverContent.modelTurn.parts` specifically for `inlineData` audio chunks, decodes base64 payloads to verify byte content, and extracts stream MIME format (`audio/pcm;rate=24000`).
  - Memory-efficient inspection: counts audio chunks and decoded byte lengths without storing raw audio on disk or accumulating large audio buffers in memory.
  - Command-line diagnostic (`src/scripts/check-gemini-greeting.ts`): run via `npm run ai:greeting` to open a session, submit greeting instruction, monitor turn completion (bounded by a 20s timeout), confirm clean closure, and print metrics (chunks, bytes, latency, format).
- **Playable Audio Saving & RIFF/WAVE Validation (V1 Checkpoint 1.4):**
  - Zero-dependency audio utility (`src/utils/wav.ts`): constructs standard 44-byte RIFF/WAVE PCM headers, enforces PCM frame alignment, and calculates exact playback duration from byte rates.
  - Synthetic test suite (`src/scripts/test-wav-synthetic.ts` / `npm run test:wav`): tests header generation, format validation, and error handling with synthetic 440Hz sine wave PCM without consuming AI quota.
  - Optional WAV save mode (`npm run ai:greeting -- --save`): buffers audio chunks in arrival order, enforces a 10 MiB buffer safeguard limit, validates mid-turn format consistency, writes canonical WAV files under `backend/tmp/audio/`, and verifies binary headers on readback.
  - Storage safety: `backend/tmp/` is ignored by Git, ensuring audio artifacts are never committed.
- **Dual Preserved Persona Presets (V1 Checkpoint 1.4.3):**
  - Modularized persona dictionary (`backend/src/config/assistant-persona.ts`) preserving two named presets: Active `callsathi-hinglish-female-v1` ("Everyday Hinglish") and Backup `callsathi-hindi-classic-v1` ("Hindi Classic").
  - System instructions direct natural, warm conversational style in simple everyday Hindi mixed with familiar English words ('message' over formal 'sandesh'), short sentences, and feminine first-person self-reference ('kar sakti hoon').
  - Keeps provider voice (audio timbre), persona instructions (style/register), and grammar distinctly separated.
  - Transparent voice reporting: identifies unconfigured voices as `"provider default — identity unconfirmed"` rather than assuming a hardcoded provider voice name.
- **Offline Failure Handling & Lifecycle Testing (V1 Checkpoint 1.5):**
  - 13 deterministic offline tests (`npm run test:ai`) covering connection drops, setup timeouts, external cancellation (`AbortSignal`), missing audio, message callback exceptions, and closure confirmation timeouts.
  - Centralized error safety utility (`backend/src/utils/error-safety.ts`) redacting query parameters, bearer tokens, passwords in URLs, and WebSocket URLs.
- **Minimal Browser Interface & Health Connectivity (V2 Checkpoint 2.1):**
  - Lightweight single-page frontend built with React 19, TypeScript, and Vite on strict port `5173`.
  - Live backend health connection checking `GET /api/health` with a 5-second `AbortController` timeout, payload validation, race-condition protection, and accessible status indicators (`Checking`, `Online`, `Unavailable`).
  - Active `Everyday Hinglish` persona display and a backend health indicator that confirms HTTP reachability.
  - Headless Chrome browser integration test (`npm run test:browser` in `frontend/`) validating load, CORS, button state, mobile viewport fit, and Retry recovery.
- **Browser Microphone Capture & Live Input-Level Meter (V2 Checkpoint 2.2):**
  - Explicit user-initiated microphone capture via `navigator.mediaDevices.getUserMedia` (audio-only with preference hints for echo cancellation, noise suppression, and auto gain control).
  - Real-time RMS input level measurement (~22 Hz) using Web Audio API (`AudioContext`, `MediaStreamAudioSourceNode`, `AnalyserNode`).
  - Zero audible feedback: microphone audio is never routed to `audioContext.destination`.
  - Explicit privacy guarantee: audio stays strictly within the browser and is not recorded, saved, or sent to the backend.
  - Granular state machine (`idle`, `requesting`, `active`, `stopping`, `error`) without premature claims of "AI listening" or "call connected".
  - Attempt sequencing, cancel-while-pending guard, partial initialization failure cleanup, unexpected disconnect handling (`track.onended`), and `pagehide` teardown.
  - User-friendly error messages based on standard `DOMException` names (`NotAllowedError`, `NotFoundError`, `NotReadableError`, `SecurityError`, etc.) with retry controls.
  - Automated Headless Chrome integration test suite verifying 18 end-to-end criteria including fake-device audio reception, meter responsiveness, error mapping, and cancellation.
- **Browser-to-Backend WebSocket Control Gateway (V2 Checkpoint 2.3):**
  - Upgraded HTTP server endpoint on `/ws/session` using the `ws` library with explicit upgrade routing.
  - Strict Origin header verification: permits only exact configured `FRONTEND_ORIGIN` (`http://localhost:5173`). Rejects missing or mismatched origins with HTTP 403.
  - Local development restriction: Origin check is transport validation, not user authentication. Endpoint is enabled only in development mode (`NODE_ENV === 'development'`).
  - Strict payload constraints: 8 KiB max payload limit (`maxPayload: 8192`), compression disabled (`perMessageDeflate: false`), and binary message rejection with close code 1003.
  - Versioned JSON control protocol: receives `session.ready` (protocolVersion 1, server-generated UUID `sessionId`), exchanges `session.ping` / `session.pong` with request ID matching.
  - Per-connection sliding-window rate limiting (30 messages per 10 seconds) and server-side heartbeat tracking.
  - Bounded graceful shutdown: clients notified with close code 1001, bounded 1.5s grace period, and socket termination fallback.
  - Frontend connection hook (`useSessionSocket`) with attempt sequencing, 5-second readiness timeout, 3-second ping timeout, and high-precision RTT measurement (`performance.now()`).
  - Comprehensive 12-scenario offline test suite (`npm run test:session`) and extended Headless Chrome CDP browser tests.

- **Local AudioWorklet Raw Sample Capture (V2 Checkpoint 2.4A):**
  - Dedicated `AudioWorkletProcessor` (`frontend/public/worklets/audio-capture-processor.js`) running on the high-priority Web Audio rendering thread in `AudioWorkletGlobalScope`.
  - Fixed 2048-frame mono block batching at native `AudioContext` sample rate (e.g. 48000 Hz) with multi-channel averaging and variable render quantum support.
  - Zero-allocation memory pool: 8 pre-allocated `Float32Array(2048)` buffers (64 KiB total memory, ~341ms headroom at 48kHz). In `process()`, zero console logging, zero promises, zero blocking, and zero allocations occur.
  - Buffer transfers via `MessagePort.postMessage` transferring `ArrayBuffer` ownership; main thread immediately recycles returned buffers back to the worklet pool.
  - Bounded memory safety with explicit `overrun` error signaling if main thread backpressure exhausts the buffer pool.
  - Silent `GainNode(0.0)` destination path preserves Web Audio clocking without any speaker audio output.
  - Strict mutual exclusion in UI and hooks between standalone microphone test and raw audio capture test (one must be stopped before starting the other).
  - Throttled UI statistics emissions (~4-5 Hz) with layout containment and tabular numerals preventing UI shaking (< 0.5px deviation).
  - Synthetic unit test suite (`npm run test:worklet` in `frontend/`) and automated Headless Chrome CDP integration tests verifying all 7 worklet lifecycle and audio acquisition criteria.

- **Streaming PCM Audio Conversion & Sample-Rate Resampling (V2 Checkpoint 2.4B):**
  - **Target Audio Format:** Verified against official Google Gemini Live API documentation (`@google/genai` Multimodal Live API). Real-time user audio input selected/native target is `16000 Hz, mono (1 channel), signed 16-bit little-endian linear PCM` (`MIME: audio/pcm;rate=16000`), transmitted as 20 ms frames (320 samples / 640 bytes). Model response speech outputs at `24000 Hz` (`audio/pcm;rate=24000`).
  - **Supported Input Sample Rates:** Supports all standard browser `AudioContext` hardware rates: `48000 Hz`, `44100 Hz`, `96000 Hz`, and `16000 Hz` (pass-through). Explicitly validates and rejects unsupported rates (e.g. 22050 Hz, 8000 Hz, <= 0).
  - **Streaming Rational Polyphase FIR Resampler:** Custom linear-phase Blackman-windowed sinc FIR polyphase filter with $\text{phases} + 1$ precomputed tables. Exact rational phase progression ($\text{step} / \text{den} = F_{in} / \gcd(F_{in}, 16000)$) guarantees zero cumulative phase drift or sample-count rounding errors across arbitrary streaming durations. Upper phase wrap ($p_0 = 63, \alpha > 0$) interpolates continuously toward tap $k + 1$ of phase 0 without boundary glitches.
  - **Anti-Alias Filtering & Delay:** Filter cutoff at 7.0–7.2 kHz with transition band from 7.0 kHz to ~10.5 kHz; achieves $> 40\text{ dB}$ attenuation above 9.5 kHz and $> 75\text{ dB}$ stopband attenuation above 11 kHz (tested at 11 kHz: $-77.1\text{ dB}$ @ 48k, $-78.3\text{ dB}$ @ 44.1k). Filter group delay is 24 input samples ($0.5\text{ ms}$) at 48 kHz, 16 input samples ($15.992\text{ samples} \approx 0.36\text{ ms}$) at 44.1 kHz, 48 input samples ($0.5\text{ ms}$) at 96 kHz, and 0 delay at 16 kHz. Causal priming and flush delay is 15 input samples at 44.1 kHz (`Math.floor((taps - 1)/2)`), which yields an exact 16,000 output frames for 44,100 input frames.
  - **PCM Quantization & Little-Endian Packing:** Finite Float32 samples are clipped to `[-1.0, 1.0]` and mapped using symmetric rounding (`-1.0 -> -32768`, `+1.0 -> 32767`, `0.0 -> 0`). Bytes are explicitly written in little-endian order (`byte0 = intVal & 0xff`, `byte1 = (intVal >> 8) & 0xff`) avoiding host platform endianness assumptions. Non-finite values (`NaN`, `+/-Infinity`) trigger controlled error aborts.
  - **20 ms Fixed Chunking, Tail Policy & Idempotent Finish:** Emits exact 20 ms PCM chunks (320 samples / 640 bytes per chunk). On normal `stop()`, causal filter delay is flushed with zero-padding and any final partial chunk is emitted as a strictly frame-aligned slice ($2k$ bytes, $1 \le k < 320$). On cancellation, error abort (overrun, conversion failure, track disconnected), or pagehide/unmount, pending data is discarded without flushing. `finish()` is idempotent (calling it repeatedly returns `[]` without fabricating frames); `push()` after `finish()` throws an explicit error.
  - **Memory Allocation Behavior:** In steady-state 2048-frame worklet streaming, retained memory is $\approx 25\text{ KiB}$ (filter table $\approx 16.25\text{ KiB}$, history $< 1\text{ KiB}$, and pending buffer $8\text{ KiB}$ capacity with $< 320$ floats pending between chunks) and transient allocation is $\approx 18\text{ KiB}$ per tick. For public converter usage with larger arbitrary inputs, `pendingBuffer` and transient arrays scale dynamically with input block size. Output chunks have independent ownership; worklet input buffers are recycled unconditionally in `try ... finally`.
  - **Session Metrics Retention:** Normal user `stop()` preserves final session counters (input frames, output frames, chunks produced, bytes produced, duration) in the UI state; counters reset upon starting a new session. Error aborts clear completed metrics.
  - **Local UI Test Card & Mutual Exclusion:** Dedicated "PCM Audio Conversion Test" card with live throttled metrics (~4–5 Hz) and strict three-way mutual exclusion with Standalone Microphone and Raw Audio Capture tests.
  - **Synthetic & Integration Test Suites:** `npm run test:pcm` (14 offline unit tests validating quantization, endianness, multi-block equivalence, zero drift, 44.1 kHz phase wrap reference accuracy, idempotent finish, and anti-alias suppression), `npm run test:lifecycle` (7 offline tests validating async cancellation, track teardown, context closure, overlapping attempts, and abort tail discard), and `npm run test:browser` (CDP Headless Chrome verification of conversion lifecycle, chunk production, and layout stability).

- **Backend WebSocket PCM Ingestion & Validation Gateway (V2 Checkpoint 2.4C1):**
  - **Endpoint & Protocol:** Development-only `/ws/session` endpoint extended to receive, validate, count, and discard streaming PCM audio frames without Gemini bridging.
  - **Explicit Stream Handshake:**
    - `audio.start` JSON control message declaring exact audio format: 16000 Hz, mono (1 channel), 16-bit signed LE (`pcm_s16le`), 320 samples per chunk. Rejects all other formats with close code 1008 (`Unsupported audio format`).
    - Responds with `audio.ready` carrying a unique server-generated `streamId`.
  - **Binary Audio Frame Rules:**
    - Ordinary chunks must be exactly 640 bytes (20 ms, 320 samples).
    - Terminal partial chunk rule: accepts at most one final partial frame of even length 2–638 bytes (matching V2C4B `finish()` output). Rejects any subsequent frames after the terminal partial chunk (code 1008). Empty (0 B), odd-byte, or oversized (> 640 B) frames are strictly rejected (code 1008).
    - Binary frames outside an active stream rejected with code 1003.
  - **Stream Teardown & Summary:**
    - `audio.stop` requiring matching `streamId`.
    - Responds with `audio.stopped` containing `streamId`, `chunksReceived`, `sampleFrames`, `pcmBytes`, and exact non-rounded `durationMs` (`sampleFrames / 16`).
    - Permits a fresh `audio.start` on the same socket with a new `streamId` and fresh counters.
  - **Separation of Rate Limits & Per-Connection Persistence:**
    - Independent control-message rate limiter (30 msgs / 10s) and per-connection audio-frame rate limiter (100 frames / 1s rolling window, providing 2.0x real-time burst allowance for 50 fps audio).
    - Audio rate-limit history is preserved across `audio.stop` and subsequent `audio.start` on the same WebSocket connection with rolling-window expiry, preventing rate-limit bypass across stream restarts while resetting only per-stream summary counters. 50 fps streaming audio does not consume control ping/pong allowance.
  - **Count-Only Synchronous Processing:** Zero buffer retention, zero audio content logging, zero recordings, no per-frame acknowledgements. State automatically cleared on disconnect, error, or bounded shutdown.
  - **Test Suite:** `npm run test:session` (23 offline unit tests covering complete lifecycle, terminal partial tail, format rejection, malformed frames, rate limit separation, interleaved pings, and graceful shutdown).

- **Browser Voice Conversation (V2.4D and V2.5):** **Start conversation** opens a development WebSocket with `audio.start` and `mode: "conversation"`. The backend forwards 16 kHz microphone audio after Gemini Live setup, relays 24 kHz PCM replies, and sends `audio.interrupted` to clear browser playback when the caller speaks. **End conversation** releases the microphone, playback, and provider session.

- **Personal Dashboard & Next.js App Router Frontend (V4):**
  - Migrated `frontend/` to **Next.js 16 App Router**, **React 19**, **TypeScript**, **Tailwind CSS v4**, selected **`shadcn/ui`** primitives (`radix-ui`), **Motion (`motion/react`)**, and **`lucide-react`** icons running on port `5173`.
  - **`/` (`Live Call`):** Calm, focused voice conversation interface for `Everyday Hinglish`, displaying live lifecycle states (`connecting`, `microphone`, `listening`, `speaking`, `interrupted`, `saving`), elapsed duration, and honest call-save confirmation or failure alerts with direct links to saved call records.
  - **`/calls` (`Saved Calls`):** Paginated newest-first call inbox backed by `GET /api/calls` with loading, empty, unavailable/error + retry, real post-call summary preview, transcript readiness, and audio track indicators.
  - **`/calls/[callId]` (`Call Detail`):** Full saved record metadata, summary status (`complete | pending | unavailable | failed`), verbatim speaker-ordered transcript timeline (`Caller` / `CallSathi`) from `GET /api/calls/:callId/transcript`, and separate caller (16 kHz) and assistant (24 kHz) WAV `<audio>` players streamed from `GET /api/calls/:callId/audio/*`.
  - **Secondary Diagnostics Workbench:** Tucks backend health/retry, `/ws/session` connection test, standalone microphone test (zero-rerender GPU meter via refs), raw AudioWorklet capture, local PCM conversion, and PCM streaming tests into a collapsed disclosure panel with mutual exclusion preserved.

### Planned Features

- **User-Selectable Male/Female Personas (Future):** Allow choosing from preserved presets via UI rather than code-level `ACTIVE_PERSONA_ID`.
- **Real Mobile Calls (V5):** Telephony carrier integration for real mobile-number call forwarding.
- **Multi-user Support (V6):** Authentication, user isolation, and multi-tenant testing.

---

## Actual Technology Stack

### Backend
- **Runtime:** Node.js 22+ (verified on Node v22.19.0)
- **Language:** TypeScript 5.7+ (strict mode, CommonJS output)
- **HTTP Framework:** Express 4.21+
- **AI SDK:** `@google/genai` (official unified Google Gen AI SDK v2.32+)
- **Schema & Validation:** Zod 3.24+
- **Environment Management:** dotenv 16.4+
- **Security:** Helmet 8.0+, CORS 2.8+ (restricted to `http://localhost:5173`)
- **Logging:** Pino 9.6+ (structured JSON logging)
- **Development Tooling:** tsx 4.19+ (TypeScript watch & execution)

### Frontend
- **Framework:** Next.js 16 (App Router) + React 19 (port `5173`)
- **Language:** TypeScript (strict mode)
- **Styling & Components:** Tailwind CSS v4 + `shadcn/ui` primitives (`radix-ui`, `clsx`, `tailwind-merge`, `class-variance-authority`)
- **Animation & Icons:** `motion` (`motion/react` with `MotionConfig reducedMotion="user"`) + `lucide-react`
- **Browser Audio & Transport:** Client-only Web Audio API (`AudioWorklet` in `public/worklets/`), polyphase FIR 16 kHz PCM conversion, native `WebSocket` (`/ws/session`), HTML5 `<audio>` WAV playback
- **Browser Testing:** Headless Chrome DevTools Protocol (CDP) automation

---

## Project Structure

```text
CALLai-Project/
├── docs/
│   ├── PLAN.md              # Project roadmap, checkpoint statuses, and architecture decisions
│   └── WORKLOG.md           # Append-only chronological task log
├── frontend/
│   ├── public/
│   │   └── worklets/
│   │       └── audio-capture-processor.js # Real-time AudioWorklet Float32 block processor
│   ├── src/
│   │   ├── api/
│   │   │   ├── calls.ts     # Typed V3 /api/calls* Read API client & error mapping
│   │   │   └── health.ts    # Typed backend health client (NEXT_PUBLIC_API_BASE_URL)
│   │   ├── app/
│   │   │   ├── calls/
│   │   │   │   ├── [callId]/page.tsx # Call detail route (summary, transcript, dual WAV players)
│   │   │   │   └── page.tsx          # Saved calls history inbox route
│   │   │   ├── globals.css  # Tailwind CSS v4 tokens & base styles
│   │   │   ├── icon.svg     # App icon
│   │   │   ├── layout.tsx   # App Router root layout
│   │   │   └── page.tsx     # Primary live conversation screen (/)
│   │   ├── components/
│   │   │   ├── ui/          # Selected shadcn/ui primitives (button, badge, card, collapsible, separator, skeleton)
│   │   │   ├── app-shell.tsx              # Header navigation & live backend health pill
│   │   │   ├── backend-status-provider.tsx # Shared health polling & MotionConfig reducedMotion
│   │   │   ├── call-detail-view.tsx       # Detail view + caller/assistant WAV players
│   │   │   ├── calls-list-view.tsx        # Paginated saved calls inbox view
│   │   │   ├── diagnostics-workbench.tsx  # Collapsible V2/V3 audio & WebSocket test workbench
│   │   │   ├── input-meter.tsx            # Zero-rerender GPU transform microphone level meter
│   │   │   ├── live-conversation-stage.tsx # Focused Hindi/English call console & state motion
│   │   │   └── voice-home-view.tsx        # Client coordinator for / conversation & diagnostics
│   │   ├── hooks/           # Client hooks for live calls, WS, mic, worklet, PCM conversion & streaming
│   │   ├── lib/             # Class merge utility & call duration/date formatters
│   │   ├── scripts/         # Worklet, PCM, lifecycle, streaming & Headless Chrome integration tests
│   │   └── services/        # Web Audio, DSP resampler, playback & WebSocket session managers
│   ├── .env.example         # Template for client-visible NEXT_PUBLIC_ variables
│   ├── .gitignore           # Git ignore rules for frontend
│   ├── components.json      # shadcn/ui configuration
│   ├── next.config.ts       # Next.js App Router configuration
│   ├── package.json         # Frontend dependencies and scripts
│   ├── postcss.config.mjs   # Tailwind CSS v4 PostCSS plugin
│   └── tsconfig.json        # Next.js TypeScript config
├── backend/
│   ├── local-reference-audio/   # Preserved reference WAV samples (git-ignored, local only)
│   ├── src/
│   │   ├── config/
│   │   │   ├── ai.ts                # Deferred Gemini configuration loader and validation
│   │   │   ├── assistant-persona.ts # Persona preset definitions (Active & Backup) & instructions
│   │   │   └── env.ts               # Startup server environment schema and validation
│   │   ├── middleware/
│   │   │   ├── error-handler.ts # Centralized HTTP error handler (400, 413, 500)
│   │   │   └── not-found.ts # 404 route handler
│   │   ├── routes/
│   │   │   └── health.routes.ts # Health check route (GET /api/health)
│   │   ├── scripts/
│   │   │   ├── check-gemini-live.ts     # Live connection CLI diagnostic (npm run ai:check)
│   │   │   ├── check-gemini-greeting.ts # Spoken greeting CLI diagnostic (npm run ai:greeting)
│   │   │   ├── test-wav-synthetic.ts    # Synthetic PCM & WAV unit tests (npm run test:wav)
│   │   │   └── test-ai-offline.ts       # Offline AI lifecycle & failure handling tests (npm run test:ai)
│   │   ├── services/
│   │   │   └── ai/
│   │   │       ├── gemini-client.ts      # Gemini client factory (createGeminiClient)
│   │   │       ├── gemini-live.service.ts # Live session lifecycle (openGeminiLiveSession)
│   │   │       └── greeting-collector.ts  # Spoken greeting turn collector & metric tracking
│   │   ├── utils/
│   │   │   ├── error-safety.ts # Error categorization and credential sanitization
│   │   │   ├── logger.ts       # Pino logger instance
│   │   │   └── wav.ts          # RIFF/WAVE PCM header encoder, validator & file writer
│   │   ├── app.ts           # Express app setup and middleware assembly
│   │   └── server.ts        # Server entry point and graceful shutdown
│   ├── .env.example         # Safe environment variable template
│   ├── .gitignore           # Git ignore rules for backend
│   ├── package.json         # Backend dependencies and scripts
│   ├── tsconfig.json        # Strict TypeScript compiler options
│   └── README.md            # Pointer to this root README
├── .gitignore               # Root git ignore rules
└── README.md                # Primary project documentation (this file)
```

---

## Installation & Running

### Prerequisites
- Node.js version `22.0.0` or higher
- npm version `10.0.0` or higher

Check your installed versions:
```bash
node -v
npm -v
```

### Running Both Services (Separate Terminals)

CallSathi consists of an Express backend on port `4000` and a Next.js App Router frontend on port `5173`. Run them in two separate PowerShell terminals:

#### Terminal 1 — Backend (Port 4000)
```powershell
cd backend
npm install
# Configure local environment variables on first run:
# Copy-Item .env.example .env
npm run dev
```
The backend starts at `http://localhost:4000`. You can verify health via:
```powershell
curl http://localhost:4000/api/health
```

#### Terminal 2 — Frontend (Port 5173)
```powershell
cd frontend
npm install
npm run dev
```
The frontend starts at `http://localhost:5173`. Open `http://localhost:5173` in your browser.

> **Environment Variables & Security Notice:**
> - Backend configuration is loaded from `backend/.env` (see `backend/.env.example`).
> - Frontend configuration defaults to `http://localhost:4000` via `NEXT_PUBLIC_API_BASE_URL` (see `frontend/.env.example`).
> - All `NEXT_PUBLIC_` variables are inlined into client-side JavaScript bundles and visible to any browser user. **Never place Gemini API keys, MongoDB URIs, or secrets in `frontend/.env`**.

### Try a browser conversation

1. Set `GEMINI_API_KEY` and `GEMINI_LIVE_MODEL` in `backend/.env`, and run the backend with `NODE_ENV=development`.
2. Open the frontend, click **Start conversation**, and allow microphone access.
3. When CallSathi shows **Connected**, ask a short question in Hindi or Hinglish and pause for a spoken reply. Try speaking again while the assistant is talking to interrupt it.
4. Click **End conversation** to release the microphone and close the session.

---

### Backend Available Commands
From within `backend/`:

| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Run server in development watch mode with `tsx` |
| `npm run typecheck` | Validate TypeScript types across `src/` without emitting files |
| `npm run build` | Compile TypeScript into production CommonJS in `dist/` |
| `npm start` | Start the compiled production server (`node dist/server.js`) |
| `npm run ai:check` | Test Gemini Live connectivity and session setup verification |
| `npm run ai:greeting` | Request spoken receptionist greeting (streaming count-only mode) |
| `npm run ai:greeting -- --save` | Request greeting and save as standard RIFF/WAVE PCM file in `tmp/audio/` |
| `npm run test:wav` | Run synthetic PCM tests verifying RIFF/WAVE header construction and error rejection |
| `npm run test:ai` | Run 14 offline failure handling, tool-calling & lifecycle tests without API credentials or network |
| `npm run test:session` | Run 23 offline tests verifying WebSocket session gateway, handshake, ping/pong, PCM audio ingestion, rate limits, and error rejection |
| `npm run test:calls` | Run V3 saved conversations tests (MongoDB call records, transcripts, GridFS WAV uploads, Read APIs, and failure isolation) |

---

### Frontend Available Commands
From within `frontend/`:

| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Start Next.js App Router development server on port `5173` |
| `npm run typecheck` | Run `next typegen && tsc --noEmit` across the Next.js codebase |
| `npm run build` | Build Next.js production application in `frontend/.next/` |
| `npm run start` | Run the built Next.js production server on port `5173` |
| `npm run lint` | Run Oxlint across Next.js routes, hooks, and components |
| `npm run test:worklet` | Run 7 synthetic AudioWorklet processor unit tests |
| `npm run test:pcm` | Run 14 synthetic tests verifying multi-rate polyphase FIR resampling & LE PCM encoding |
| `npm run test:lifecycle` | Run 7 lifecycle & ownership tests verifying teardown, metrics retention, and error aborts |
| `npm run test:streaming` | Run unit & lifecycle tests verifying SessionSocketManager audio methods and PcmStreamingManager |
| `npm run test:browser` | Run Headless Chrome CDP integration tests against Next.js `next start` (live call, `/calls`, `/calls/[callId]`, WAV `<audio>` playback, diagnostics & layout stability) |

---

### Troubleshooting Connection & CORS Errors

- **Port 5173 Requirement (`http://localhost:5173`):**
  The Next.js frontend scripts bind `-p 5173` to match the backend's strict CORS and WebSocket `Origin` allowlist (`FRONTEND_ORIGIN = http://localhost:5173`). If another dev server process is still occupying port 5173, terminate it before starting Next.js:
  ```powershell
  # Check which process is using port 5173 on Windows PowerShell:
  Get-NetTCPConnection -LocalPort 5173 -ErrorAction SilentlyContinue | Select-Object OwningProcess
  ```
- **Backend Status Shows "Unavailable":**
  1. Verify Terminal 1 (Backend) is running and accessible at `http://localhost:4000/api/health`.
  2. Verify that `FRONTEND_ORIGIN` in `backend/.env` is set to `http://localhost:5173`.
  3. Click the **Retry** button in the CallSathi web UI once the backend has started.
- **Scope Distinction:**
  A status of "Online" in the browser UI confirms HTTP reachability to the local Express backend on port 4000. It does *not* test Gemini Live WebSocket connectivity or API credentials.

---

### WebSocket Connection Testing & Protocol Guide

CallSathi includes a browser-to-backend WebSocket control channel on `/ws/session` to establish transport readiness and measure round-trip latency before live audio streaming is connected.

#### Protocol Specification (v1)
1. **Server Readiness Handshake (`session.ready`):**
   Upon accepting an upgraded WebSocket connection, the backend immediately sends:
   ```json
   {
     "type": "session.ready",
     "protocolVersion": 1,
     "sessionId": "<server-generated UUID>"
   }
   ```
   The browser UI stays in `Connecting` until this message is received and validated, ensuring the transport is fully ready.

2. **Application Ping / Pong (`session.ping` / `session.pong`):**
   The browser can send an application ping with a unique request ID (1–64 characters):
   ```json
   {
     "type": "session.ping",
     "requestId": "ping-abc1234"
   }
   ```
   The backend replies with matching request ID:
   ```json
   {
     "type": "session.pong",
     "requestId": "ping-abc1234"
   }
   ```
   The browser calculates high-precision round-trip time (`performance.now()`).

3. **Security & Guardrails:**
   - **Local Development Scope:** Origin verification (`FRONTEND_ORIGIN = http://localhost:5173`) ensures browser isolation. It is not user authentication; this endpoint is strictly enabled in development mode.
   - **Payload Limits:** Maximum incoming frame payload is 8 KiB (`maxPayload: 8192`). Larger frames are rejected with close code 1009.
   - **Binary Message Rules:** Binary frames are rejected with close code 1003 when no audio stream is active. During an active stream, binary frames containing validated 16 kHz mono signed 16-bit little-endian PCM frames (20 ms / 640 B, plus at most one final partial tail chunk) are counted and discarded.
   - **Separate Rate Limiting:** JSON control messages are limited to 30 messages in 10 seconds (code 1008). Streaming audio frames are metered by an independent rolling-window limiter (default: 100 frames / 1s window, providing 2.0x real-time burst allowance) that persists across stream restarts on the same WebSocket connection.
   - **Bounded Graceful Shutdown:** During server shutdown, clients receive close code 1001 with a 1.5s grace period before socket termination.

---

### PCM Streaming Testing Guide (Milestone V2 Checkpoint 4C2)

CallSathi includes a browser-to-backend **PCM Streaming Test** flow to verify real-time 16 kHz 16-bit mono PCM transmission over the WebSocket gateway before connecting live Gemini Live voice sessions.

#### Protocol Flow
1. **Prerequisite:** An active `session.ready` connection must be established via the **Connection Test** card.
2. **Handshake (`audio.start` &rarr; `audio.ready`):** On clicking **Start PCM streaming**, the browser sends:
   ```json
   {
     "type": "audio.start",
     "format": {
       "sampleRate": 16000,
       "channels": 1,
       "bitDepth": 16,
       "encoding": "pcm_s16le",
       "byteOrder": "little-endian",
       "samplesPerChunk": 320
     }
   }
   ```
   The browser waits for `audio.ready` with a server-generated `streamId` *before* requesting browser microphone permissions or acquiring hardware audio tracks.
3. **Streaming Audio Frames:** Once `audio.ready` is confirmed, the browser acquires the microphone, accumulates samples into 2048-frame mono blocks on the AudioWorklet thread, resamples to 16 kHz using the polyphase FIR resampler, and transmits 640-byte (20 ms) binary frames directly over the WebSocket. Frames are counted and discarded by the backend; no audio buffers are retained on client or server.
4. **Teardown & Server Summary (`audio.stop` &rarr; `audio.stopped`):** On clicking **Stop PCM streaming**, the converter flushes any final tail chunk (transmitted as binary), then sends:
   ```json
   {
     "type": "audio.stop",
     "streamId": "<active-stream-id>"
   }
   ```
   The backend responds with `audio.stopped` containing confirmed server metrics (`chunksReceived`, `sampleFrames`, `pcmBytes`, `durationMs`).
5. **Four-Way Mutual Exclusion:** The four audio input modes (Microphone Test, Raw Audio Capture Test, local PCM Conversion Test, and PCM Streaming Test) are strictly mutually exclusive: starting any one mode disables the other three.
6. **Clean Restart:** The same open WebSocket connection supports multiple consecutive streaming sessions.

#### Manual Testing Steps
1. Start backend (`npm run dev` in `backend/`) and frontend (`npm run dev` in `frontend/`).
2. Open `http://localhost:5173`.
3. In the **Connection Test** card, click **Connect to backend** and wait for `Connected`.
4. In the **PCM Streaming Test** card, click **Start PCM streaming**.
5. Speak into your microphone and observe **Chunks transmitted**, **Bytes transmitted**, and **Transmitted duration** incrementing live.
6. Click **Stop PCM streaming** and observe:
   - State returns to `Idle`.
   - **Server confirmed chunks**, **Server confirmed bytes**, and **Server duration** are populated from the backend's `audio.stopped` message and match client transmitted metrics.
7. Click **Start PCM streaming** again to verify clean stream restart on the same WebSocket connection.

#### Manual Testing Guide
1. Launch backend and frontend:
   - Backend: `cd backend && npm run dev` (starts on port 4000)
   - Frontend: `cd frontend && npm run dev` (starts on port 5173)
2. Open `http://localhost:5173` in your browser.
3. In the **Connection Test** section, click **Connect to backend**:
   - The status pill transitions from `Disconnected` to `Connecting`, then to `Connected` once `session.ready` is verified.
   - The server-assigned UUID `Session ID` is displayed.
4. Click **Send test ping**:
   - The button shows `Measuring...` while ping is pending.
   - The round-trip time is displayed (e.g. `4.8 ms`).
5. Click **Disconnect**:
   - The status pill returns to `Disconnected`.
6. Click **Connect to backend** again to confirm clean reconnection.

---

### Microphone Testing & Permissions Troubleshooting

CallSathi includes a local browser microphone verification section to test audio input capture before connecting to live AI conversations.

#### Manual Testing Guide
1. Start the frontend: `cd frontend && npm run dev`.
2. Open `http://localhost:5173` in your browser.
3. In the **Microphone Test** section, click **Start microphone**.
4. When prompted by your browser, grant microphone permission.
5. Speak into your microphone and observe the **Relative input level** meter reacting dynamically to your voice in real time.
6. Click **Stop microphone** and verify that:
   - The status pill returns to `Idle`.
   - The meter immediately resets to `0%`.
   - Your browser's active microphone indicator (recording dot in the tab or address bar) turns off.

#### Troubleshooting Common Microphone Errors
- **Permission Denied (`NotAllowedError`):**
  If permission was blocked or dismissed, click the lock/tune icon in your browser URL bar, change **Microphone** to **Allow**, and click **Retry microphone**.
- **No Device Found (`NotFoundError`):**
  Ensure a microphone or headset is connected and enabled in your operating system's sound settings (`Settings > System > Sound > Input` on Windows).
- **Device Busy (`NotReadableError`):**
  Another application (e.g. Zoom, Teams, Discord) may have exclusive control over the microphone hardware. Close conflicting applications and click Retry.
- **Insecure Context (`SecurityError`):**
  Modern browsers restrict `getUserMedia()` to secure origins. `http://localhost:5173` and `http://127.0.0.1:5173` are considered secure development contexts. Accessing the app over a local network IP (e.g. `http://192.168.x.x:5173`) requires HTTPS.
- **Strict Privacy Isolation:**
  Audio captured during the microphone test stays entirely within your local browser's Web Audio pipeline (`AnalyserNode`). It is **never recorded, stored, or transmitted** to the backend server or any external API. In addition, microphone audio is never connected to `audioContext.destination`, ensuring zero audible echo or feedback.

---

### Saved Conversations, Receptionist Behavior & Read APIs (Milestone V3–V4)

When a browser voice conversation starts via **Start conversation**, CallSathi acts strictly as a phone receptionist answering on behalf of the owner (`backend/src/config/assistant-persona.ts`):
- **On-Topic Receptionist Guardrails:** Greets callers in Everyday Hinglish (or Hindi), asks one clear question at a time to learn caller identity, reason for calling, message, and optional callback details, repeats important details for confirmation, and steers off-topic questions (e.g. maths, trivia, general chat) back to the owner's call without answering unrelated queries or inventing owner commitments.
- **Confirmed End-Call Tool (`end_call`):** When the caller finishes, CallSathi asks `"Aur kuch batana hai, ya main call end kar doon?"` before triggering the Gemini Live `end_call` function call (or honors direct hang-up requests). On `end_call`, the backend notifies the browser (`conversation.ending` -> `conversation.end_requested`), stops forwarding upstream audio, lets the spoken goodbye finish playing in the browser (`PcmPlayback.whenDrained()`), stops microphone tracks, and finalizes the call (`endReason: 'assistant_end'`). Manual **End conversation** remains available at all times (`endReason: 'user_end'`).
- **Durable Persistence (`calls`, `call_transcript_entries`, GridFS `call_audio`):** Requires `MONGODB_URI` and `MONGODB_DB_NAME` in `backend/.env` (`mongodb://127.0.0.1:27017` / `callsathi` for local dev). Saves call metadata, speaker transcripts, 16 kHz caller WAV + 24 kHz assistant WAV recordings in GridFS, and an asynchronous post-call summary.
- **Honest Finalization Handshake:** On end, the browser waits for `conversation.finalized` before closing the WebSocket so database or recording failures surface explicitly in the UI instead of claiming `"Call saved."`.

#### Saved Calls & Settings APIs (Local Development Scope)
| Method & Path | Description |
| :--- | :--- |
| `GET /api/calls?limit=20&cursor=...` | List saved calls newest-first with bounded cursor pagination (`limit` 1–100) |
| `GET /api/calls/:callId` | Retrieve a single call record (`status`, `endReason`, `durationMs`, audio/transcript/summary states) |
| `GET /api/calls/:callId/transcript` | Retrieve ordered `caller` and `assistant` transcript entries with relative timestamps |
| `GET /api/calls/:callId/audio/caller` | Stream the caller's 16 kHz mono WAV track from GridFS (`Content-Type: audio/wav`) |
| `GET /api/calls/:callId/audio/assistant` | Stream CallSathi's 24 kHz mono WAV track from GridFS (`Content-Type: audio/wav`) |
| `DELETE /api/calls/:callId` | Delete a saved call record, transcript entries, and GridFS WAV files (`404` if missing) |
| `GET /api/settings` | Read current owner info (`ownerName`, `ownerAvailability`, `callbackNote`), active persona preset, and available presets |
| `PUT /api/settings` | Update owner info and select between approved personas (`callsathi-hinglish-female-v1` / `callsathi-hindi-classic-v1`) |

---

## Environment Variables

All configuration is managed through environment variables or a local `backend/.env` file:

| Variable | Required At | Type | Allowed Values / Format | Default | Description |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `NODE_ENV` | Startup | String | `development`, `test`, `production` | `development` | Runtime environment mode |
| `PORT` | Startup | Integer | `1` – `65535` | `4000` | Port for the HTTP server |
| `FRONTEND_ORIGIN` | Startup | URL | Valid `http://` or `https://` origin | `http://localhost:5173` | Allowed origin for CORS |
| `LOG_LEVEL` | Startup | String | `fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent` | `info` | Minimum log level for Pino |
| `GEMINI_API_KEY` | On AI Call | String | Secret key from Google AI Studio | *None* | Secret key to access Gemini API |
| `GEMINI_LIVE_MODEL`| On AI Call | String | Valid Live model identifier | `gemini-3.8-live` | Voice-capable Live model |
| `GEMINI_VOICE`     | Optional   | String | Valid prebuilt voice name | `Puck` (provider default) | Prebuilt voice identifier for speech synthesis |
| `GEMINI_SUMMARY_MODEL` | Optional | String | Valid text model identifier | `gemini-3.1-flash-lite-preview` | Model used for post-call summaries |
| `MONGODB_URI`      | On Save/Read | String | `mongodb://` or `mongodb+srv://` URI | `mongodb://127.0.0.1:27017` (template) | MongoDB connection string for saved calls |
| `MONGODB_DB_NAME`  | On Save/Read | String | Valid database name | `callsathi` (template) | MongoDB database name for V3 collections |

### Documented Live Model & Speech Configuration
- **Live Model (`gemini-3.8-live`)**: Official real-time audio-capable Live model documented for the Gemini Developer API (`BidiGenerateContent`).
- **Prebuilt Voice Selection (`GEMINI_VOICE`)**: Supported prebuilt voices documented for speech synthesis include:
  - `Puck`: Upbeat persona (default if omitted)
  - `Kore`: Firm persona
  - `Aoede`: Breezy persona
  - `Fenrir`: Excitable persona
- **Language & Accent Guiding**: The Gemini Live API does not expose discrete language codes or accent parameters for bidirectional sessions. Language (Hindi-first), pronunciation (Indian English), and natural code-switching (Hinglish) are directed entirely via prompt-based system instructions.

- Official documentation: [https://ai.google.dev/gemini-api/docs/live-api](https://ai.google.dev/gemini-api/docs/live-api)

### Assistant Persona Presets

Assistant personality, conversational rules, and diagnostic greeting phrases are configured in `backend/src/config/assistant-persona.ts`. CallSathi preserves two validated presets:

| Preset ID | Display Name | Role & Conversational Style | Status | Reference Audio |
| :--- | :--- | :--- | :--- | :--- |
| `callsathi-hinglish-female-v1` | **Everyday Hinglish** | Natural everyday Hindi mixed with familiar English words, short sentences, polite feminine self-reference (`kar sakti hoon`), no scripted customer-service tone. | **Active** (Default) | `backend/local-reference-audio/ref-callsathi-hinglish-female-v1.wav` |
| `callsathi-hindi-classic-v1` | **Hindi Classic** | Polite Hindi-first receptionist persona with clear Indian English support and explicit language-following rules. Recovered exactly from V1C4.1. | Backup Preset | `backend/local-reference-audio/ref-callsathi-hindi-classic-v1.wav` |

- **Active Preset Switch:** Controlled by `ACTIVE_PERSONA_ID` in `backend/src/config/assistant-persona.ts`.
- **Single Source of Truth:** `openGeminiLiveSession()` and `npm run ai:greeting` automatically resolve system instructions and diagnostic greeting text directly from the active preset.
- **Reference Audio Storage:** Audio reference files are stored locally in `backend/local-reference-audio/`. This directory is git-ignored. *Note: Local copies are retained on disk, but require external off-machine backup for permanent disaster recovery.*

> **Security Notice:**
> - Never commit `.env` or paste real credentials into source files or pull requests.
> - `backend/.env` is ignored by Git.
> - CORS protects browser origins but is not an authentication layer.

---

## Gemini Live Diagnostic Tool (`npm run ai:check`)

The diagnostic script connects to Gemini, waits for setup confirmation (`setupComplete`), cleanly closes the session, and exits.

### Running the Diagnostic
In `backend/`:
```bash
npm run ai:check
```

### Expected Output Format (when credentials are valid)
```text
Gemini Live: connecting (model: gemini-3.8-live)
Gemini Live: session ready (742ms)
Gemini Live: closing session
Gemini Live: session closed
Connection check passed
```

### Expected Output (Without Configured Credentials)
```text
Configuration check failed:
- Gemini configuration error: Missing or blank required setting(s): GEMINI_API_KEY, GEMINI_LIVE_MODEL. Please set them in your backend/.env file.

Please configure GEMINI_API_KEY and GEMINI_LIVE_MODEL in backend/.env
```

---

## Gemini Live Greeting Tool (`npm run ai:greeting`)

The greeting tool connects to Gemini Live, requests a spoken receptionist greeting, validates wire-level audio transmission, and can optionally encode and save the greeting as a standard RIFF/WAVE PCM audio file.

### Operation Modes
1. **Streaming Count-Only Mode (Default):**
   - Command: `npm run ai:greeting`
   - Purpose: Verifies live session setup, sends instruction, decodes base64 chunk lengths, and measures latency without retaining audio in memory or saving files.
2. **WAV Save Mode:**
   - Command: `npm run ai:greeting -- --save`
   - Purpose: Retains chunks in arrival order (guarded by a 10 MiB safeguard limit), validates frame alignment, writes a canonical 44-byte RIFF/WAVE PCM file under `backend/tmp/audio/`, and verifies header integrity on readback.

### Audio Format & Provider Assumptions
- **Sample Rate:** `24000 Hz` dynamically parsed from the returned MIME type (`audio/pcm;rate=24000`).
- **Channel Count:** `1` (mono), based on the official Gemini Live audio output specification.
- **Bit Depth:** `16-bit` signed linear PCM (little-endian), based on the official Gemini Live API specification.
- **Byte Rate:** `48,000 bytes/sec` (24000 samples/sec * 1 channel * 2 bytes/sample).
- **Block Alignment:** `2 bytes` per frame.

> **API Quota Note:**
> Each greeting invocation sends instructions and generates streaming audio tokens over the Gemini Live API. Avoid invoking in rapid succession to conserve project quota. Use `npm run test:wav` to run synthetic unit tests offline without consuming AI quota.

### Running the Greeting Diagnostic

**Streaming count-only:**
```bash
npm run ai:greeting
```

**Save to playable WAV file:**
```bash
npm run ai:greeting -- --save
```

*(From project root: `npm --prefix backend run ai:greeting -- --save`)*

### Listening to Saved WAV Audio
Audio files are saved under `backend/tmp/audio/` with unique filenames (e.g., `greeting-<timestamp>-<id>.wav`). This directory is git-ignored.

To listen to the generated audio on your machine:
- **Windows (PowerShell):**
  ```powershell
  Start-Process backend\tmp\audio\greeting-<timestamp>-<id>.wav
  ```
- **macOS:**
  ```bash
  open backend/tmp/audio/greeting-<timestamp>-<id>.wav
  ```
- **Linux:**
  ```bash
  xdg-open backend/tmp/audio/greeting-<timestamp>-<id>.wav
  ```
- Or open the file directly in any media player (VLC, Windows Media Player, QuickTime, Audacity).

### Expected Output: Streaming Mode (`npm run ai:greeting`)
```text
Gemini Live: connecting (model: gemini-3.8-live)
Gemini Live: session ready (1394ms)
Gemini Live: requesting spoken greeting...
Gemini Live: turn complete (5176ms)
Gemini Live: closing session
Gemini Live: session closed

Model: gemini-3.8-live
Audio chunks received: 14
Decoded audio bytes: 222240
Audio format: audio/pcm;rate=24000
First-audio latency: 569ms
Turn completed: yes
Session closure confirmed: yes
Greeting generation check passed
```

### Expected Output: Save Mode (`npm run ai:greeting -- --save`)
```text
Gemini Live: connecting (model: gemini-3.8-live, voice: provider default — identity unconfirmed)
Gemini Live: session ready (1751ms)
Gemini Live: requesting spoken greeting...
Gemini Live: turn complete (5599ms)
Gemini Live: closing session
Gemini Live: session closed

Model: gemini-3.8-live
Persona ID: callsathi-hinglish-female-v1
Persona Name: Everyday Hinglish
Voice: provider default — identity unconfirmed
Audio chunks received: 12
Decoded audio bytes: 200640
Audio format: audio/pcm;rate=24000
First-audio latency: 1443ms
Turn completed: yes
Session closure confirmed: yes
WAV file: D:\CALLai-Project\backend\tmp\audio\greeting-1793491205354-1e80027d.wav
Sample rate: 24000 Hz
Channels: 1 (mono, provider default)
Bit depth: 16-bit LE (provider default)
Duration: 4.18s
WAV file size: 200684 bytes
Header verification: passed (valid RIFF/WAVE PCM header)
WAV saved; listening verification passed (approved by owner)
Greeting generation check passed
```

> **Listening Verification & Persona History:**
> - **Playback Clarity (V1C4):** Confirmed by project owner on `greeting-1793488417715-245a8190.wav`.
> - **Hindi Voice Clarity & Pronunciation (V1C4.1):** Approved by project owner on `greeting-1793489441871-ddfed1d9.wav`. Preserved as Backup Preset `callsathi-hindi-classic-v1` ("Hindi Classic") in `backend/local-reference-audio/ref-callsathi-hindi-classic-v1.wav`.
> - **Formal Female Sample (V1C4.2):** Rejected by project owner on `greeting-1793490593877-66964146.wav` as overly formal and theatrical. Preserved for provenance in `backend/tmp/audio/`.
> - **Everyday Hinglish Persona (V1C4.3):** Listened and **approved by project owner** on `greeting-1793491205354-1e80027d.wav`. Preserved as Active Preset `callsathi-hinglish-female-v1` ("Everyday Hinglish") in `backend/local-reference-audio/ref-callsathi-hinglish-female-v1.wav`.
> - **Failure Handling & Cleanup (V1C5):** Verified offline via `npm run test:ai` across 13 failure, timeout, and cancellation scenarios.
> - **Version 1 Integration Review (V1C6):** **VERIFIED**. Live regression test confirmed clean session lifecycle and generated valid WAV (`greeting-1793493384839-982c8018.wav`, 5.4s, 259,200 bytes audio). Acoustic review of the new sample is pending owner listening.
> - **Milestone V1 Status:** **COMPLETE & VERIFIED**. Ready to proceed to Milestone V2 (Browser Voice Prototype).

---

## Offline Failure Handling & Lifecycle Testing (`npm run test:ai`)

CallSathi includes an offline test suite that verifies failure handling, timeouts, resource reclamation, and error safety without requiring real Google AI credentials or network connectivity.

### Running Offline AI Tests
In `backend/`:
```bash
npm run test:ai
```
*(From project root: `npm --prefix backend run test:ai`)*

### Tested Scenarios
1. **Successful Setup & Confirmed Closure:** Normal connection lifecycle and confirmed remote closure.
2. **Connection Rejection & Early Provider Disconnect:** Provider closing before `setupComplete` is rejected promptly rather than reported as ready.
3. **Setup Timeout & Late Session Teardown:** When connection setup exceeds the timeout, late-resolving sessions are automatically closed by background hooks.
4. **Cancellation via AbortSignal:** External cancellation while connecting and while a session is active.
5. **Unexpected Disconnection:** Unexpected provider drops during an active turn immediately fail waiting operations without waiting for full response timeouts.
6. **Incomplete Responses & Turn Timeout:** Responses completing with 0 audio bytes and turns that never complete fail with deterministic errors.
7. **Message Callback Exception Safety:** Exceptions in `onMessage` are captured and routed to `onError` without uncaught exceptions crashing the process.
8. **Closure Confirmation Timeout:** When a provider fails to acknowledge disconnect within `closeTimeoutMs`, closure failure is raised rather than falsely reporting success.
9. **Concurrent & Duplicate Events:** Concurrent `handle.close()` calls await the same operation without racing; duplicate `onclose` events do not double-reject or throw.
10. **Original Error Preservation:** When cleanup fails following an original operational error, the primary error is preserved and the cleanup issue is reported separately.
11. **Save-Mode Safety:** Failed or aborted turns never create partial WAV files and never touch or delete pre-existing audio recordings.
12. **Credential Sanitization & Stable Error Categories:** Ensures query parameters, bearer tokens, passwords in URLs, and raw WebSocket URLs are redacted in CLI output across 7 stable categories:
    - `Configuration error`
    - `Connection failure`
    - `Timeout`
    - `Cancellation`
    - `Provider rejection`
    - `Response failure`
    - `Closure failure`
13. **Persona Preset Data Integrity:** Validates active and backup presets offline without requiring local reference recordings on disk.

### SDK Cancellation Limitation
The installed Google Gen AI SDK (`@google/genai` `v2.32.0`) does not expose an `AbortSignal` or cancellation parameter in `client.live.connect()`. Our service wraps the connection in `Promise.race` with an explicit cancellation flag and attaches a `.then((session) => session.close())` hook. If the underlying TCP connection hangs indefinitely before opening or receiving an event, the socket cannot be forcibly aborted through documented SDK APIs until the transport times out or resolves.

---

## Health Check Endpoint

### `GET /api/health`

Verifies that the backend process is running and accepting HTTP requests.

**Request:**
```http
GET /api/health HTTP/1.1
Host: localhost:4000
```

**Response (HTTP 200 OK):**
```json
{
  "success": true,
  "data": {
    "status": "ok",
    "service": "ai-receptionist-backend",
    "timestamp": "2026-11-01T03:30:00.000Z",
    "uptimeSeconds": 42
  }
}
```

*Note: This endpoint reports process uptime only; it runs independently and does not require Gemini credentials.*

---

## Current Scope & Limitations

### What Versions 1–4 Currently Implement
- **SDK Configuration & Client Factory:** Lazy environment validation (`@google/genai`) for Gemini Developer API.
- **Gemini Live Receptionist & Confirmed `end_call` Tool:** Bidirectional browser-to-Gemini Live audio bridge with strict receptionist guardrails, function-call-driven goodbye drain + finalization (`assistant_end`), and manual Hang-up (`user_end`).
- **Audio Pipeline:** AudioWorklet Float32 capture -> 16 kHz polyphase FIR PCM16 upstream streaming and 24 kHz real-time playback with barge-in interruption and pre-finalize drain.
- **Durable MongoDB Persistence & V4 APIs:** Call records, speaker-ordered transcripts, separate 16k/24k GridFS WAV tracks, asynchronous post-call summaries, call deletion, and MongoDB-backed owner/persona settings (`GET /api/calls*`, `DELETE /api/calls/:callId`, `GET/PUT /api/settings`).
- **Next.js App Router Console & Inbox (V4):** `/` live call console with restrained state indicators, live caller mic activity bar, configured owner/persona display, duration, save confirmation, recent calls, and collapsed diagnostics; `/calls` filterable/searchable call history; `/calls/[callId]` call metadata, summary, transcript, WAV playback, and two-step delete; `/settings` owner details & persona selector.
- **Offline Failure & Lifecycle Tests:** Backend (`test:wav`, `test:ai`, `test:session`, `test:calls`) and frontend (`typecheck`, `lint`, `test:worklet`, `test:pcm`, `test:lifecycle`, `test:streaming`, `test:browser`) verification suites.

### What Is Planned for Future Milestones
1. **Mobile Telephony Integration (V5):** Direct cellular carrier bridging (Twilio/Exotel/Telnyx SIP/Media Streams) into CallSathi's backend audio pipeline.
2. **Authentication & Multi-User Isolation (V6):** Securing dashboard and WebSocket endpoints before any non-local deployment.

### Unresolved Deployment Risk: SDK Socket Cancellation
The official `@google/genai` (`v2.32.0`) SDK `client.live.connect()` method does not accept an `AbortSignal` or timeout option. Our application wraps connection attempts in `Promise.race` with an explicit cancellation flag and attaches a `.then((session) => session.close())` hook. If the underlying TCP connection hangs during handshake before emitting an event, our application promise rejects promptly, but the underlying socket cannot be forcibly aborted through documented SDK APIs until the transport times out or fails. This remains an unresolved deployment risk for containerized environments.

---

## Official Documentation References

- [Gemini Multimodal Live API Documentation](https://ai.google.dev/gemini-api/docs/multimodal-live)
- [Google Gen AI SDK for JavaScript / TypeScript (GitHub)](https://github.com/googleapis/js-genai)
- [Gemini API Models Overview](https://ai.google.dev/models/gemini)
- [Google AI Studio API Keys](https://aistudio.google.com/app/apikey)
