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
- **Female Assistant Persona & Everyday Hinglish (V1 Checkpoint 1.4.2 & 1.4.3):**
  - Modularized persona architecture (`src/config/assistant-persona.ts`) defining active preset `callsathi-female-v1` ("CallSathi — Everyday Hinglish").
  - Directs natural, warm conversational style in simple everyday Hindi mixed with familiar English words ('message' over formal 'sandesh') and short sentences.
  - Enforces feminine first-person self-reference ('kar sakti hoon') while avoiding formal Hindi, scripted customer-service tones, or theatricality.
  - Keeps provider voice (audio timbre), persona instructions (style/register), and grammar distinctly separated.
  - Transparent voice reporting: identifies unconfigured voices as `"provider default — identity unconfirmed"` rather than assuming a hardcoded provider voice name.

### Planned Features (Not Yet Implemented)
- **User-Selectable Male/Female Personas (V2/V4):** Allow users to choose from a library of active personas and conversational styles.
- **Failure Handling & Session Cleanup (V1.5):** Manage unexpected disconnects and network drops.
- **Browser Voice Conversation (V2):** WebRTC/WebSocket browser client allowing interactive two-way speech.
- **Saved Conversations (V3):** MongoDB database persistence for call transcripts, metadata, and audio recordings.
- **Personal Dashboard (V4):** Web inbox to browse incoming calls, play recordings, and read summaries.
- **Real Mobile Calls (V5):** Telephony carrier integration for real mobile-number call forwarding.
- **Multi-user Support (V6):** Authentication, user isolation, and multi-tenant testing.

---

## Actual Technology Stack

- **Runtime:** Node.js 22+ (verified on Node v22.19.0)
- **Language:** TypeScript 5.7+ (strict mode, CommonJS output)
- **HTTP Framework:** Express 4.21+
- **AI SDK:** `@google/genai` (official unified Google Gen AI SDK v2.32+)
- **Schema & Validation:** Zod 3.24+
- **Environment Management:** dotenv 16.4+
- **Security:** Helmet 8.0+, CORS 2.8+
- **Logging:** Pino 9.6+ (structured JSON logging)
- **Development Tooling:** tsx 4.19+ (TypeScript watch & execution)

---

## Project Structure

```text
CALLai-Project/
├── docs/
│   ├── PLAN.md              # Project roadmap, checkpoint statuses, and architecture decisions
│   └── WORKLOG.md           # Append-only chronological task log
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

### Setup Steps
1. Navigate to the backend directory:
   ```bash
   cd backend
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Configure local environment variables:
   ```bash
   cp .env.example .env
   ```
   *(On Windows PowerShell: `Copy-Item .env.example .env`)*

### Available Commands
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
| `npm run test:ai` | Run 13 offline failure handling & lifecycle tests without API credentials or network |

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

### What Version 1 Implements
- **SDK Configuration & Client Factory:** Lazy environment validation (`@google/genai`) for Gemini Developer API.
- **Gemini Live Lifecycle:** Session establishment over WebSocket, setup acknowledgement verification (`setupComplete`), and clean remote closure.
- **Receptionist Spoken Greeting:** Single-turn spoken audio greeting generation (`npm run ai:greeting`).
- **PCM & RIFF/WAVE Serialization:** Canonical 44-byte WAV encoding, frame alignment validation, and post-write header inspection (`npm run ai:greeting -- --save`).
- **Two Preserved Persona Presets:** Active `callsathi-hinglish-female-v1` ("Everyday Hinglish") and backup `callsathi-hindi-classic-v1` ("Hindi Classic").
- **Offline Failure & Lifecycle Tests:** 13 simulated offline tests verifying error categories, timeouts, cancellations, unexpected drops, and file safety without credentials (`npm run test:ai`).

### What Is Planned for Future Milestones (Not in Version 1)
1. **Browser Voice Conversation (Milestone V2):** Web Audio capture, microphone streaming, and bidirectional full-duplex conversations.
2. **Interactive Multilingual Switching (Milestone V2):** Dynamic caller-driven language and accent switching in real-time.
3. **Multi-Persona Selection UI (Milestone V4):** User interface for selecting active voices and conversational styles.
4. **Call Persistence & Database (Milestone V3):** Saving recordings, transcripts, and metadata in MongoDB.
5. **Call Summarization (Milestone V3 / V4):** Post-call structured summary generation.
6. **Mobile Telephony Integration (Milestone V5):** Direct cellular carrier bridging (Twilio/Telnyx SIP trunking).

### Unresolved Deployment Risk: SDK Socket Cancellation
The official `@google/genai` (`v2.32.0`) SDK `client.live.connect()` method does not accept an `AbortSignal` or timeout option. Our application wraps connection attempts in `Promise.race` with an explicit cancellation flag and attaches a `.then((session) => session.close())` hook. If the underlying TCP connection hangs during handshake before emitting an event, our application promise rejects promptly, but the underlying socket cannot be forcibly aborted through documented SDK APIs until the transport times out or fails. This remains an unresolved deployment risk for containerized environments.

---

## Official Documentation References

- [Gemini Multimodal Live API Documentation](https://ai.google.dev/gemini-api/docs/multimodal-live)
- [Google Gen AI SDK for JavaScript / TypeScript (GitHub)](https://github.com/googleapis/js-genai)
- [Gemini API Models Overview](https://ai.google.dev/models/gemini)
- [Google AI Studio API Keys](https://aistudio.google.com/app/apikey)
