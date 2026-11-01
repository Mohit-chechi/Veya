# CallSathi — Project Roadmap & Architecture Plan

This document tracks the phased implementation roadmap, checkpoint verification statuses, and architectural decision records for CallSathi.

---

## Roadmap & Milestone Statuses

Status definitions:
- **`TODO`**: Planned, not yet implemented.
- **`IN PROGRESS`**: Currently being developed.
- **`BLOCKED`**: Progress halted awaiting prerequisite or external dependency.
- **`IMPLEMENTED`**: Code exists in repository.
- **`VERIFIED`**: Code verified against automated or manual acceptance checks.

| Milestone | Description | Status | Evidence / Notes |
| :--- | :--- | :--- | :--- |
| **V0** | Backend foundation | **VERIFIED** | Code inspected in commit `9d0657b`. Express app, logging, error handling, health endpoint, env validation, and graceful shutdown all passed automated tests. |
| **V1** | Gemini integration | **VERIFIED** | Bidirectional Gemini Live session lifecycle, receptionist spoken greeting generation, RIFF/WAVE PCM file creation, two preserved persona definitions, and 13-scenario offline failure handling test suite all verified. |
| **V2** | Browser voice conversation | **TODO** | Interactive WebRTC/WebSocket browser audio call with receptionist. |
| **V3** | Saved conversations | **TODO** | Database persistence for recordings, transcripts, and metadata. |
| **V4** | Personal dashboard | **TODO** | Web interface to review calls, playback recordings, and view summaries. |
| **V5** | Real mobile calls | **TODO** | Telephony provider integration and PSTN forwarding to AI receptionist. |
| **V6** | Multiple users and final testing | **TODO** | Multi-tenant auth, user isolation, and end-to-end reliability testing. |

---

## Milestone V1: Gemini Integration Checkpoints

Current focus: Establishing low-latency, bidirectional voice communication with Gemini.

| Checkpoint | Scope | Status | Notes & Verification State |
| :--- | :--- | :--- | :--- |
| **1.1 SDK and configuration** | Install `@google/genai`, validate env vars lazily, client factory (`createGeminiClient`). | **IMPLEMENTED** | Code exists in commit `84722e2`. Automated tests verified lazy validation, whitespace handling, and error throwing. |
| **1.2 Open and close a live session** | Connect to Gemini Live API over WebSocket (`gemini-3.8-live`), confirm `setupComplete`, cleanly disconnect. CLI diagnostic (`npm run ai:check`). | **VERIFIED** | Owner-provided verification evidence: Session connected in 1389ms, setup confirmed, closed cleanly with `npm run ai:check` using `gemini-3.8-live`. |
| **1.3 Receive a spoken greeting** | Trigger model to initiate conversation with a spoken receptionist greeting. CLI diagnostic (`npm run ai:greeting`). | **VERIFIED** | Executed `npm run ai:greeting` using `gemini-3.8-live`. Received 14 audio chunks (222,240 bytes of `audio/pcm;rate=24000`), first-audio latency 569ms, turn completed in 5176ms, and clean session closure confirmed. |
| **1.4 Verify playable audio** | Stream and decode response audio chunks into playable PCM/WAV format. CLI diagnostic (`npm run ai:greeting -- --save`). | **VERIFIED** | Owner confirmed playback clarity of saved WAV file (`greeting-1793488417715-245a8190.wav`). Audio was clear and understandable. Owner noted American accent and requested Hindi-first tuning. |
| **1.4.1 Voice tuning & Hindi introduction** | Configure Hindi-first speaking style, Indian English pronunciation guidance, and optional prebuilt voice selection (`GEMINI_VOICE`). | **VERIFIED** | Owner approved clarity & pronunciation of Hindi sample (`greeting-1793489441871-ddfed1d9.wav`). Retained as baseline preferred reference. |
| **1.4.2 Female assistant persona (Warm)** | Modularize persona configuration (`callsathi-female-v1`), enforce feminine Hindi self-reference ('कर सकती हूँ'), and accurately report unconfirmed provider voice default. | **IMPLEMENTED** | Created `src/config/assistant-persona.ts`. Diagnostic generated `greeting-1793490593877-66964146.wav` (6.56s). Rejected by owner as overly formal/theatrical. |
| **1.4.3 Everyday conversational Hinglish** | Simplify speaking instructions to simple Hindi mixed with familiar English ('message'), short sentences, and feminine self-reference ('kar sakti hoon'). | **VERIFIED** | Owner approved V1C4.3 sample (`greeting-1793491205354-1e80027d.wav`). Preserved two named presets in `src/config/assistant-persona.ts`: Active `callsathi-hinglish-female-v1` ('Everyday Hinglish') and Backup `callsathi-hindi-classic-v1` ('Hindi Classic'). Reference audio copied to `backend/local-reference-audio/`. |
| **1.5 Failure handling and cleanup** | Manage WebSocket disconnects, network interruptions, and resource teardown. | **VERIFIED** | Verified offline via `npm run test:ai` across 13 failure, timeout, and cancellation scenarios using controllable fake client seam. Tested setup failure, unexpected disconnect, response timeout, missing audio, message callback crashes, closure timeout, concurrent close deduplication, error preservation, and save-mode file isolation. Documented SDK cancellation boundary. |
| **1.6 Final verification and docs** | End-to-end integration test of V1 pipeline and documentation update. | **VERIFIED** | Live greeting regression test (`npm run ai:greeting -- --save`) succeeded on `gemini-3.8-live` generating valid WAV (`greeting-1793493384839-982c8018.wav`, 5.4s, 259,200 bytes audio, `callsathi-hinglish-female-v1`). Extracted reusable `savePcmChunksToWavFile` and `createGreetingCollector`. All 13 offline tests, typecheck, build, synthetic WAV tests, and health endpoint passed. Milestone V1 complete. |

---

## Architecture Decisions

### Confirmed Decisions

1. **Node.js 22+ with TypeScript CommonJS Target**
   - **Decision:** Target `CommonJS` module format in `tsconfig.json` (`"module": "CommonJS"`).
   - **Rationale:** Ensures clean compatibility with Node.js 22 runtime without requiring `.js` import path extensions in TypeScript source files or loader flags.

2. **Official Google Gen AI SDK (`@google/genai`)**
   - **Decision:** Use Google's modern `@google/genai` package (v2.32+) rather than legacy `@google/generative-ai`.
   - **Rationale:** `@google/genai` is the designated official SDK supporting Gemini 2.0+ models and the bidirectional Multimodal Live WebSocket API (`client.live`).

3. **Deferred (Lazy) Validation for AI Credentials**
   - **Decision:** Validate core HTTP server variables (`PORT`, `NODE_ENV`, `FRONTEND_ORIGIN`, `LOG_LEVEL`) at process launch in `src/config/env.ts`, while keeping `GEMINI_API_KEY` and `GEMINI_LIVE_MODEL` validation lazy inside `getGeminiConfig()` (`src/config/ai.ts`).
   - **Rationale:** Prevents application startup crashes if the owner is running maintenance, building, or checking `/api/health` before adding API credentials.

4. **Structured Pino JSON Logging & Leak Prevention**
   - **Decision:** Use structured JSON logs with Pino, generating a unique `X-Request-Id` UUID per request.
   - **Rationale:** Production-grade observability without ever logging request bodies, cookies, authorization headers, or sensitive query strings.

5. **Centralized Error Handling Contract**
   - **Decision:** All errors return a uniform format: `{ "success": false, "error": { "code": "...", "message": "..." } }`.
   - **Rationale:** Enforces predictable client responses while ensuring internal exception messages and stack traces are suppressed from client responses and logged server-side only.

6. **Gemini Live Session Readiness Verification & Cleanup Lifecycle (V1C2)**
   - **Decision:** Distinguish transport `onopen` from session setup readiness. `openGeminiLiveSession()` awaits `setupComplete` from Gemini before resolving. Early socket close/error events reject immediately rather than leaving the SDK promise hanging.
   - **Rationale:** Gemini transmits configuration rejection (e.g. invalid key or bad model) via an immediate close frame after socket connection. Rejecting early prevents 20-second hangs and ensures late-created sessions are promptly torn down.

7. **Spoken Greeting Protocol & Audio Turn Handling (V1C3)**
   - **Decision:** Submit greeting instruction via `session.sendClientContent({ turns: [...], turnComplete: true })`. Pre-register message listeners before connect to capture early `serverContent` events. Decode base64 audio chunks (`part.inlineData.data`) to compute byte counts without retaining raw buffers in memory. Wait for `msg.serverContent.turnComplete === true` with a 20s response timeout before closing.
   - **Rationale:** Sending `turnComplete: true` instructs the model to begin generating audio immediately. Inspecting `inlineData` strictly for `audio/*` MIME types ensures text or metadata parts are not miscounted as audio bytes. Cleaning up sessions promptly after `turnComplete` prevents idle WebSocket timeouts and quota burn.

8. **RIFF/WAVE Audio Serialization & Provider Format Assumptions (V1C4)**
   - **Decision:** Build a zero-dependency, focused RIFF/WAVE utility (`src/utils/wav.ts`) using Node.js Buffers. Construct canonical 44-byte headers with little-endian fields and 2-byte word padding. Parse sample rate from MIME metadata (`audio/pcm;rate=24000`), and assume provider-documented defaults for channel count (1 mono) and sample depth (16-bit signed integer LE). Enforce a 10 MiB safeguard memory limit when `--save` is enabled, while retaining zero-buffering streaming count mode when `--save` is omitted.
   - **Rationale:** Avoids heavy third-party media or FFmpeg dependencies for standard PCM encapsulation. Enforces data integrity through frame alignment checks (`length % blockAlign === 0`) and post-write header inspection before presenting files to the user.

9. **Conversational Persona, Language Guiding & Voice Configuration (V1C4.1)**
   - **Decision:** Control assistant language (Hindi-first, natural Hinglish code-switching, and Indian English pronunciation) via natural language system instructions rather than proprietary API knobs. Support optional prebuilt voice selection via `speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName` (`GEMINI_VOICE`), preserving provider default when omitted.
   - **Rationale:** Gemini Live does not expose discrete language code or accent knobs for real-time bidirectional sessions; linguistic style, vocabulary level, and bilingual adaptation are best shaped through explicit role-definition prompts.

10. **Persona Modularization & Female Assistant Preset (V1C4.2)**
    - **Decision:** Extract persona configuration into `src/config/assistant-persona.ts`, maintaining a single active preset (`callsathi-female-v1`, "CallSathi — Warm") with explicit feminine Hindi self-reference ('मदद कर सकती हूँ', 'पहुँचा दूँगी', 'नोट कर रही हूँ'). Distinctly separate three concerns: Provider Voice (audio timbre), Persona Instructions (style/register), and Feminine Hindi Grammar (self-reference). Report omitted voice as `"provider default — identity unconfirmed"` rather than assuming a specific voice name.
    - **Rationale:** Ensures clean separation of concerns without creating an over-engineered multi-preset framework prematurely. Strictly guides the model's self-referential grammar while leaving caller/owner speech gender-neutral.

11. **Everyday Conversational Hinglish Approval (V1C4.3)**
    - **Decision:** The owner listened and approved the simplified, natural conversational Hinglish style in `greeting-1793491205354-1e80027d.wav`. It uses everyday Hindi mixed with familiar English words ('message'), short sentences, and feminine self-reference ('kar sakti hoon').
    - **Rationale:** Proved significantly more natural and conversational than the rejected formal V1C4.2 sample, while maintaining clear pronunciation.

12. **Dual Named Preset Preservation & Reference Audio Isolation**
    - **Decision:** Define two named presets in `src/config/assistant-persona.ts`:
      1. `callsathi-hinglish-female-v1` ("Everyday Hinglish") — active default.
      2. `callsathi-hindi-classic-v1` ("Hindi Classic") — exact restored V1C4.1 backup.
      Provide a code-level `ACTIVE_PERSONA_ID` constant to switch presets without rewriting prompts. Copy approved reference audio files into `backend/local-reference-audio/` with descriptive filenames (`ref-callsathi-hinglish-female-v1.wav` and `ref-callsathi-hindi-classic-v1.wav`) and git-ignore the directory.
    - **Rationale:** Preserves both the approved active persona and the liked baseline fallback. Isolates audio files from temporary directories while preventing binary audio bloat in the Git repository. External backup is recommended for permanent off-machine reference.

13. **Offline Failure Injection Seam, Lifecycle Safety & SDK Cancellation Boundaries (V1C5)**
    - **Decision:** 
      1. Introduce a lightweight dependency-injection seam (`client?: LiveClientLike`, `signal?: AbortSignal`) into `openGeminiLiveSession` allowing deterministic offline testing without credentials, network, or duplicate service implementations.
      2. Ensure test portability by removing physical reference recording assertions from `npm run test:wav` and `npm run test:ai`.
      3. Deduplicate concurrent `handle.close()` calls via a shared execution promise, guard against duplicate provider disconnect events, ensure early `onMessage` exceptions reject prompt setup, and remove `.unref()` on session timers to prevent premature Node event loop exits.
      4. Standardize error classification into 7 stable categories (`Configuration error`, `Connection failure`, `Timeout`, `Cancellation`, `Provider rejection`, `Response failure`, `Closure failure`) and implement credential sanitization (`sanitizeMessage`) for CLI logs.
      5. Document SDK cancellation boundary: `@google/genai` does not support socket cancellation during `client.live.connect()`; late resolution hooks guarantee teardown once connected, but hung transports cannot be forcibly cancelled before provider response.
    - **Rationale:** Ensures deterministic testability and robust production failure handling without risking resource leaks or reporting false success.

---

### Unresolved Decisions & Future Requirements

1. **Multi-Persona Selection (V2 / V4):**
   - Future requirement: Users will eventually select from multiple male and female voice personas with different conversational styles. For now, the active preset is selected via `ACTIVE_PERSONA_ID` in code without UI or DB overhead.
2. **WebSocket Server Implementation for Live Audio (V1.2 / V2):**
   - Evaluating whether to use the `ws` package mounted directly onto the existing HTTP server instance or a standalone WebSocket gateway.
2. **Audio Streaming Format & Sample Rate (V1.4 / V2):**
   - Gemini Live API accepts PCM 16-bit linear audio at 16kHz or 24kHz. Need to determine browser audio capture conversion pipeline (Web Audio API `AudioWorklet` streaming raw PCM vs compressed audio).
3. **Database & Data Modeling (V3):**
   - Database confirmed as MongoDB; decision pending on whether to use Mongoose ODM or the native MongoDB Node.js driver for simpler schema control.
4. **Telephony Carrier Integration (V5):**
   - Carrier provider (Twilio Media Streams vs Telnyx Call Control vs SIP trunking) to bridge cellular PSTN calls into the backend WebRTC/WebSocket pipeline.
5. **Frontend Application Framework (V4):**
   - Dashboard framework choice between Vite + React SPA vs Next.js.
