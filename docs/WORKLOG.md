# CallSathi — Worklog & Task History

This document maintains an append-only, chronological record of all engineering checkpoints and tasks performed in the CallSathi repository.

---

## 2026-11-01 — Task ID: V0 (Checkpoint 1: Backend Foundation)

### Task Instruction (Summary)
Construct the production backend foundation for CallSathi. Build the core server structure with Node.js 22+, TypeScript (strict mode), Express, Zod environment validation, dotenv, CORS, Helmet, and Pino structured logging. Requirements include a health check endpoint (`GET /api/health`), centralized error handling with uniform JSON responses (handling 400 malformed JSON, 404 not found, 413 payload > 100KB, 500 internal server error), request ID tracking (`X-Request-Id`), and graceful shutdown on `SIGTERM`/`SIGINT` with a 10-second termination fallback. Exclude database, audio streaming, AI calling, and frontend.

### What Was Implemented & Files Changed
- Initialized Git repository and root `.gitignore`.
- Created `backend/package.json` and `backend/package-lock.json` with Express, Helmet, CORS, dotenv, Zod, and Pino.
- Created `backend/tsconfig.json` configuring strict TypeScript targeting Node.js CommonJS in `dist/`.
- Created `backend/.gitignore` and `backend/.env.example`.
- Created `backend/src/config/env.ts` with Zod validation for `NODE_ENV`, `PORT`, `FRONTEND_ORIGIN`, and `LOG_LEVEL`.
- Created `backend/src/utils/logger.ts` configuring structured Pino JSON logging with ISO timestamps.
- Created `backend/src/routes/health.routes.ts` providing `GET /api/health`.
- Created `backend/src/middleware/not-found.ts` providing standard 404 response handler.
- Created `backend/src/middleware/error-handler.ts` providing uniform 400, 413, and 500 error responses without leaking internal exception messages or stack traces.
- Created `backend/src/app.ts` assembling security middleware, CORS origin filtering, 100 KB JSON limits, per-request UUID generation, request logging, routes, and error handling.
- Created `backend/src/server.ts` starting the HTTP listener and managing graceful shutdown.
- Created `backend/README.md` with initial backend documentation.

### Related Commit Hash
`9d0657b3d52379368372295b960abdadc1548e8f`

### Checks Run & Actual Results
- **Dependency installation:** `npm install` completed with clean lockfile (`audited 105 packages in 13s`).
- **Typecheck:** `npm run typecheck` (`tsc --noEmit`) exited with code 0 (0 errors).
- **Production build:** `npm run build` compiled clean CommonJS bundles into `backend/dist/`.
- **Application boot:** `node dist/server.js` started on port 4001 successfully.
- **GET /api/health:** Returned HTTP 200 with `{ success: true, data: { status: "ok", service: "ai-receptionist-backend", ... } }` and valid `X-Request-Id`.
- **404 handler:** `GET /api/nonexistent-route` returned HTTP 404 with `{ success: false, error: { code: "NOT_FOUND", ... } }`.
- **Malformed JSON:** Body with invalid JSON syntax returned HTTP 400 with `code: "INVALID_JSON"`.
- **Oversized payload:** Body exceeding 100 KB (105 KB test payload) returned HTTP 413 with `code: "PAYLOAD_TOO_LARGE"`.
- **Invalid PORT validation:** Tested `PORT="99999"` and `PORT="not-a-number"`; process aborted with exit code 1 and clean descriptive diagnostic message without printing secrets.
- **Graceful shutdown:** `SIGTERM` signal triggered `server.close()` and process exited cleanly with code 0.

### Checks Not Run & Why
- Database connectivity, authentication, and AI streaming were not run because they were explicitly out of scope for the V0 backend foundation.

### Problems, Fixes, & Remaining Blockers
- **Problem:** PowerShell shell syntax error when using `&&` operator during git commit.
- **Fix:** Switched to `;` statement separator in PowerShell.
- **Remaining Blockers:** None for V0.

### Manual Actions Required From Project Owner
- None for V0.

---

## 2026-11-01 — Task ID: V1C1 (Checkpoint 1.1: Gemini SDK and Configuration)

### Task Instruction (Summary)
Prepare the existing Node.js + Express backend to use Gemini by installing the official Google Gen AI SDK (`@google/genai`) and configuring environment validation. Do not start a voice conversation or send API requests yet. Add `GEMINI_API_KEY` and `GEMINI_LIVE_MODEL` to `.env.example`. Create `src/config/ai.ts` with `getGeminiConfig()` validating credentials lazily when called (not on module import). Create `src/services/ai/gemini-client.ts` with `createGeminiClient()` returning `{ client, model }`. Ensure the health check still works without Gemini credentials. Update documentation.

### What Was Implemented & Files Changed
- Installed `@google/genai@^2.32.0` in `backend/package.json` and updated `backend/package-lock.json`. (Did not install deprecated `@google/generative-ai`).
- Created `backend/src/config/ai.ts` defining `GeminiConfig` type and `getGeminiConfig()` function with lazy validation and whitespace trimming.
- Created `backend/src/services/ai/gemini-client.ts` implementing `createGeminiClient()` factory returning `{ client: GoogleGenAI, model: string }`.
- Updated `backend/.env.example` adding `GEMINI_API_KEY=` and `GEMINI_LIVE_MODEL=gemini-2.0-flash-exp` with explanatory comments.
- Updated `backend/README.md` with Gemini SDK details, key acquisition instructions, and model guidelines.

### Related Commit Hash
`84722e24a4b918deb6ee4aaa9f1a65e6cbd17d2e`

### Checks Run & Actual Results
- **Git ignore verification:** Confirmed `backend/.env` is ignored by Git and untracked; contents were never read or printed.
- **Typecheck:** `npm run typecheck` (`tsc --noEmit`) exited with code 0 (0 errors).
- **Production build:** `npm run build` compiled clean CommonJS bundles into `backend/dist/`.
- **Deferred validation:** Importing `ai.ts` and `gemini-client.ts` without Gemini environment variables threw no errors.
- **Missing configuration error:** Calling `getGeminiConfig()` without env vars threw readable error: `Gemini configuration error: Missing or blank required setting(s): GEMINI_API_KEY, GEMINI_LIVE_MODEL...`.
- **Whitespace rejection:** Passing whitespace-only strings rejected with error and did not leak values.
- **Client factory instantiation:** Calling `createGeminiClient()` with valid mock values returned an initialized `GoogleGenAI` instance and model string.
- **Health endpoint autonomy:** Booted compiled server without Gemini env vars on port 4002; `GET /api/health` returned HTTP 200 with `{ status: "ok" }`.

### Checks Not Run & Why
- Live network requests to Gemini Live API (`client.live.connect`): Explicitly prohibited in V1C1 to preserve AI API quota until V1.2.

### Problems, Fixes, & Remaining Blockers
- None encountered.

### Manual Actions Required From Project Owner
- Obtain a Gemini API key from [Google AI Studio](https://aistudio.google.com/app/apikey).
- Add `GEMINI_API_KEY=<your-key>` and `GEMINI_LIVE_MODEL=gemini-2.0-flash-exp` to local `backend/.env`.

---

## 2026-11-01 — Task ID: Documentation Setup (Roadmap, Worklog, and Primary README)

### Task Instruction (Summary)
Set up minimal project documentation without changing application behavior or implementing another checkpoint. Maintain one primary `README.md` and avoid duplicating contents across multiple files. Maintain `docs/PLAN.md` recording roadmap (V0 through V6) and checkpoints for V1 (1.1 through 1.6), using statuses TODO, IN PROGRESS, BLOCKED, IMPLEMENTED, VERIFIED. Record V0 as previously reported complete (with supporting evidence inspected) and mark V1C1 as the next task. Include an architecture-decisions section with actual choices and unresolved decisions. Maintain `docs/WORKLOG.md` as an append-only log with required fields. Do not auto-commit.

### What Was Implemented & Files Changed
- Created `README.md` at project root as the single primary documentation hub.
- Updated `backend/README.md` with a concise pointer to `../README.md` to eliminate documentation drift and duplication.
- Created `docs/PLAN.md` with complete roadmap (V0 to V6), V1 checkpoints (1.1 to 1.6), statuses, and architecture decisions.
- Created `docs/WORKLOG.md` with append-only task history capturing V0, V1C1, and the documentation setup task.

### Related Commit Hash
None (uncommitted working tree changes; auto-commit was explicitly prohibited).

### Checks Run & Actual Results
- **Typecheck verification:** Ran `npm run typecheck` in `backend/` to verify zero regressions: passed with 0 errors.
- **File path validation:** Confirmed `README.md`, `backend/README.md`, `docs/PLAN.md`, and `docs/WORKLOG.md` exist and reference each other accurately.
- **Git status verification:** Checked `git status` to ensure only documentation files are modified/untracked.

### Checks Not Run & Why
- None; all documentation-specific verification steps completed.

### Problems, Fixes, & Remaining Blockers
- None.

### Manual Actions Required From Project Owner
- Review the new documentation files.
- Commit the documentation updates when satisfied.

---

## 2026-11-01 — Task ID: V1C2 (Checkpoint 1.2: Open and Close Real Gemini Live Session)

### Task Instruction (Summary)
Implement CallSathi V1C2: open one real Gemini Live session and close it cleanly without sending audio or conversation inputs. Identify currently documented audio-capable Live models and connection syntax using official Gemini Developer API docs and `@google/genai` types (re-evaluating previous `gemini-2.0-flash-exp` assumption). Create `src/services/ai/gemini-live.service.ts` with `openGeminiLiveSession()` using `createGeminiClient()`, configuring audio output (`Modality.AUDIO`), registering a CallSathi receptionist system instruction, and distinguishing socket open from confirmed session readiness (`setupComplete`). Implement a 20s connection timeout and 5s closure timeout with safe cleanup of late-created connections. Create `src/scripts/check-gemini-live.ts` with command `npm run ai:check` to validate config, connect, wait for readiness, request closure, wait for closure confirmation, print output, and exit. Update `.env.example`, `README.md`, `docs/PLAN.md`, and append to `docs/WORKLOG.md`. Do not auto-commit.

### What Was Implemented & Files Changed
- `backend/src/services/ai/gemini-live.service.ts`: Created session service implementing `openGeminiLiveSession()` returning `LiveSessionHandle` (`model`, `close()`, `isClosed()`). Configures `responseModalities: [Modality.AUDIO]` and CallSathi receptionist system instruction. Distinguishes transport `onopen` from `setupComplete`. Adds early rejection on socket close, 20s connection timeout, 5s closure timeout, and late session cleanup.
- `backend/src/scripts/check-gemini-live.ts`: Created standalone CLI diagnostic testing local configuration, live session setup, and clean closure with stage logging and categorized error messages.
- `backend/package.json`: Added `"ai:check": "tsx src/scripts/check-gemini-live.ts"` script.
- `backend/.env.example`: Updated model configuration examples.
- `README.md`: Updated with V1C2 details, `npm run ai:check` diagnostic commands, expected output, and documentation references.
- `docs/PLAN.md`: Updated Checkpoint 1.2 status to `IMPLEMENTED` and recorded live session lifecycle architecture decision.

### Related Commit Hash
None (uncommitted working tree per instruction: "Do not auto-commit").

### Checks Run & Actual Results
- **Typecheck:** `npm run typecheck` (`tsc --noEmit`) passed with 0 errors.
- **Production build:** `npm run build` compiled clean CommonJS bundles into `backend/dist/`.
- **Health check autonomy:** Booted server and tested `GET /api/health` without AI credentials; returned HTTP 200 with `{ status: "ok" }`.
- **Missing AI configuration check:** Executed `npm run ai:check` without credentials; process failed cleanly before opening a connection, printed descriptive configuration error, and exited with code 1.
- **Partial AI configuration check:** Executed with only `GEMINI_API_KEY` set; failed with missing `GEMINI_LIVE_MODEL` and exited with code 1.
- **Service timeout & late cleanup test:** Tested with 50ms timeout; rejected cleanly and cleaned up timers.
- **Early failure rejection test:** Verified that when the WebSocket closes before `setupComplete` (e.g. invalid key close frame 1007), the setup promise rejects immediately instead of hanging.

### Checks Not Run & Why
- Live provider connection against Gemini servers: Not run because real `GEMINI_API_KEY` was not present in local `backend/.env`.

### Problems, Fixes, & Remaining Blockers
- **Problem:** In `@google/genai`, the internal `setupCompletePromise` does not automatically reject if the WebSocket closes or errors before receiving `setupComplete`.
- **Fix:** Registered callbacks before connecting and explicitly raced `client.live.connect()` against early socket error/close events.
- **Remaining Blocker:** Owner needs to configure real `GEMINI_API_KEY` in local `backend/.env` to run the live connection check.

### Manual Actions Required From Project Owner
- Add real `GEMINI_API_KEY` and `GEMINI_LIVE_MODEL=gemini-3.8-live` to `backend/.env`.
- Run `npm run ai:check` from `backend/` to verify real live session setup and clean closure against your account.

---

## 2026-11-01 — Task ID: V1C2 Review & Official Model Alignment

### Task Instruction (Summary)
Review and finish verification of CallSathi V1C2 without starting V1C3. Read current official Gemini Developer API Live documentation. Distinguish Developer API models from Vertex AI models and old SDK examples. Select one currently documented audio-capable Live model with exact identifier and official documentation URL. Update `.env.example` and `README.md` accordingly, removing unsupported/unverified fallback suggestions. Do not modify actual `.env`. Inspect session service and diagnostic for confirmed setup readiness, late connection cleanup on timeout/cancellation, confirmed closure before success, and credential redaction. Run typecheck and build. Update `PLAN.md` and append to `WORKLOG.md`, keeping V1C2 `IMPLEMENTED` until a real session opens and closes. If credentials are absent, stop and give exact `.env` settings and command.

### What Was Implemented & Files Changed
- **Official Model Identification:** Identified `gemini-3.8-live` as the current official Gemini Developer API real-time audio Live model documented on `https://ai.google.dev/gemini-api/docs/live-api`. Removed legacy preview/experimental fallback model suggestions.
- `backend/src/services/ai/gemini-live.service.ts`:
  - Added explicit assertion on `session.setupComplete || isSetupComplete` before marking readiness.
  - Hardened closure confirmation: `handle.close()` now races against a 5-second timeout and throws `Session closure unconfirmed: provider did not acknowledge disconnect` if the provider fails to acknowledge closure within 5s, ensuring closure is confirmed before success.
- `backend/src/scripts/check-gemini-live.ts`:
  - Expanded `sanitizeMessage()` to scrub `key=`, `access_token=`, `token=`, `api_key=`, and raw WebSocket URLs to prevent any credential or connection URL leaks.
  - Added explicit handling for unconfirmed closure errors.
- `backend/.env.example`: Updated model configuration to `GEMINI_LIVE_MODEL=gemini-3.8-live` with documentation link `https://ai.google.dev/gemini-api/docs/live-api`.
- `README.md`: Updated environment table, documentation references, and expected diagnostic output with `gemini-3.8-live`.
- `docs/PLAN.md`: Updated Checkpoint 1.2 to reflect `gemini-3.8-live` and the code hardening findings, keeping status as `IMPLEMENTED`.

### Related Commit Hash
None (uncommitted working tree per instruction: "Do not auto-commit").

### Checks Run & Actual Results
- **Official documentation audit:** Verified on `ai.google.dev/gemini-api/docs/live-api` that `gemini-3.8-live` is the official model for `BidiGenerateContent` WebSocket streaming.
- **Code review & inspection:**
  1. *Readiness setup confirmation:* Confirmed `session.setupComplete` is explicitly asserted.
  2. *Timeout & cancellation cleanup:* Confirmed 20s timeout cancels setup and closes late sessions via `.then(session => if (isCancelled) session.close())`.
  3. *Closure confirmation:* Confirmed `handle.close()` throws if the provider fails to send a close confirmation within 5s, preventing false positive success exits.
  4. *Credential safety:* Confirmed all error messages pass through `sanitizeMessage()` with zero raw error or URL logging.
- **Typecheck:** `npm run typecheck` (`tsc --noEmit`) passed with 0 errors.
- **Production build:** `npm run build` compiled clean CommonJS bundles into `dist/`.
- **Local credential check:** Confirmed `GEMINI_API_KEY` and `GEMINI_LIVE_MODEL` are absent in local `backend/.env`. Diagnostic not executed against live servers to prevent dummy requests or error spam.

### Checks Not Run & Why
- Live provider connection against Gemini servers: Not run during assistant inspection because real `GEMINI_API_KEY` was not present at the time. (Subsequenced by owner verification below).

### Problems, Fixes, & Remaining Blockers
- **Defect found during inspection:** `handle.close()` previously resolved silently on timeout if the provider failed to confirm disconnect.
- **Fix:** Enforced a throw on closure timeout so that unconfirmed closure causes the diagnostic to exit with code 1.
- **Verification Result:** V1C2 verified via owner execution.

### Owner-Provided Verification Evidence
The project owner executed `npm run ai:check` with valid credentials in their terminal, producing:
```text
Gemini Live: connecting (model: gemini-3.8-live)
Gemini Live: session ready (1389ms)
Gemini Live: closing session
Gemini Live: session closed
Connection check passed
```
This confirms end-to-end WebSocket connectivity, setup completion, and clean disconnect against the real Gemini Live API using `gemini-3.8-live`.

---

## 2026-11-01 — Task ID: V1C3 (Checkpoint 1.3: Receive Spoken Greeting from Gemini Live)

### Task Instruction (Summary)
Implement CallSathi V1C3: request one spoken greeting from Gemini Live and confirm that actual audio is received over the Live WebSocket session. Open one session, send a single text greeting instruction ("Introduce yourself as CallSathi, an AI assistant, and ask how you can help. Keep your spoken greeting to one short sentence in English.") using `sendClientContent`, decode base64 audio chunks without storing audio files or retaining full raw buffers in memory, wait for turn completion bounded by a 20s response timeout, cleanly close the session, and output measured metrics (Model, Audio chunks received, Decoded audio bytes, Audio format, First-audio latency, Turn completed, Session closure confirmed, Greeting generation check passed). Add `npm run ai:greeting` script. Do not implement microphone input, audio playback, audio file saving, browser UI, telephony, or summaries (playback deferred to V1C4). Update `docs/PLAN.md`, `docs/WORKLOG.md`, and `README.md`. Do not auto-commit.

### What Was Implemented & Files Changed
- `backend/src/services/ai/gemini-live.service.ts`:
  - Extended `LiveSessionHandle` interface with `sendTextTurn(text: string): void`.
  - Implemented `sendTextTurn` using `activeSession.sendClientContent({ turns: [{ role: 'user', parts: [{ text }] }], turnComplete: true })`.
  - Added `onMessage?: (msg: LiveServerMessage) => void` and `onError?: (err: Error) => void` to `OpenLiveSessionOptions`.
  - Added safe `try/catch` wrapper around `onMessage` invocation to forward message handling failures to `onError` or reject early.
- `backend/src/scripts/check-gemini-greeting.ts`:
  - Created standalone greeting diagnostic script.
  - Implemented pre-connection `onMessage` hook to count audio chunks, decode base64 data to compute byte size, extract MIME type, and capture `firstAudioLatencyMs` and `turnComplete`.
  - Implemented monotonic latency tracking using `performance.now()` for connection time, first-audio latency, and response duration.
  - Enforced 20s response timeout and 5s closure timeout.
  - Added `SIGINT` (Ctrl+C) signal handler for graceful session abort.
  - Handled sanitized error reporting and structured telemetry summary output.
- `backend/package.json`:
  - Added script `"ai:greeting": "tsx src/scripts/check-gemini-greeting.ts"`.
- `docs/PLAN.md`:
  - Marked Checkpoint 1.2 as **`VERIFIED`** citing owner-provided terminal verification evidence.
  - Marked Checkpoint 1.3 as **`VERIFIED`** with measured live execution metrics.
  - Added Architecture Decision 7 for Spoken Greeting Protocol & Audio Turn Handling.
- `README.md`:
  - Documented `npm run ai:greeting` command, workflow, expected output, and quota notes.
  - Clarified that audio playback verification is deferred to Checkpoint 1.4.

### Related Commit Hash
None (uncommitted working tree per instruction: "Do not auto-commit").

### Checks Run & Actual Results
- **Typecheck:** `npm --prefix backend run typecheck` (`tsc --noEmit`) exited with code 0 (0 errors).
- **Production build:** `npm --prefix backend run build` compiled clean CommonJS bundles into `backend/dist/`.
- **Git ignore verification:** Confirmed `backend/.env` remains untracked and ignored by Git.
- **Live greeting diagnostic (`npm --prefix backend run ai:greeting`):**
  - Executed successfully against real Gemini Live API using `gemini-3.8-live`.
  - Exact terminal output:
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
  - Exit code: 0.

### Checks Not Run & Why
- Audio playback through speakers / sound card: Out of scope for V1C3; deferred to Checkpoint V1C4.
- Saving audio file to disk: Out of scope for V1C3; memory-efficient byte tallying used.
- Browser UI / WebRTC streaming: Scheduled for Milestone V2.

### Problems, Fixes, & Remaining Blockers
- None encountered. The connection, prompt transmission, audio streaming, and session closure executed cleanly on the first run.

### Manual Actions Required From Project Owner
- None required for V1C3. The live greeting test has passed with verified metrics. Owner can optionally run `npm run ai:greeting` in `backend/` at any time to verify greeting response metrics.

---

## 2026-11-01 — Task ID: V1C4 (Checkpoint 1.4: Save AI Greeting as Valid WAV File)

### Task Instruction (Summary)
Extend the existing greeting diagnostic with an optional `--save` mode to save the received AI greeting as a standard RIFF/WAVE PCM audio file under `backend/tmp/audio/` so the project owner can listen and verify audio quality. Preserve count-only streaming behavior when `--save` is not enabled. Verify Gemini Live audio format specifications (16-bit signed integer little-endian, 1 channel mono, 24kHz parsed dynamically from MIME `audio/pcm;rate=24000`). Create a zero-dependency RIFF/WAVE utility (`src/utils/wav.ts`) using Node.js Buffers to write canonical 44-byte headers, handle word alignment padding, calculate byte rate and block alignment, and validate PCM frame alignment. Safeguard memory with a 10 MiB buffer limit in save mode. Write the WAV file only after turn completion and confirmed closure, with exclusive write flag (`wx`). Inspect the header on readback. Add `tmp/` to `.gitignore`. Verify using synthetic PCM first without making unnecessary AI calls. Keep V1C4 `IMPLEMENTED` until human listening verification is completed. Do not auto-commit.

### What Was Implemented & Files Changed
- `backend/src/utils/wav.ts`:
  - Created lightweight RIFF/WAVE PCM audio utility with zero external media dependencies.
  - Implemented `validatePcmFormat`: validates sample rate, channels, and bit depth.
  - Implemented `parseSampleRateFromMime`: extracts positive integer sample rate from MIME metadata (`audio/pcm;rate=24000` -> 24000).
  - Implemented `createWavBuffer`: builds canonical 44-byte RIFF/WAVE header with little-endian fields, enforces frame alignment (`pcmData.length % blockAlign === 0`), and handles RIFF 2-byte word padding.
  - Implemented `parseWavHeader`: validates binary header fields (`RIFF`, `WAVE`, `fmt `, `data`, `AudioFormat === 1`), matches declared sizes against buffer length, and calculates playback duration.
- `backend/src/scripts/test-wav-synthetic.ts`:
  - Created standalone unit test suite testing PCM format validation, MIME parsing, 440Hz sine wave WAV generation and parsing, and error rejection on empty, misaligned, and corrupted buffers.
- `backend/src/scripts/check-gemini-greeting.ts`:
  - Added `--save` command-line flag detection.
  - Maintained default count-only streaming behavior when `--save` is omitted (zero audio buffering).
  - Enabled arrival-order chunk accumulation when `--save` is passed, guarded by a 10 MiB buffer safeguard limit and format consistency checks.
  - Validated frame alignment on concatenated buffer.
  - Ensured WAV file is written strictly after successful turn completion and confirmed session closure.
  - Saved files under `backend/tmp/audio/greeting-<timestamp>-<id>.wav` using reliable path resolution (`path.resolve(__dirname, '../../tmp/audio')`).
  - Added exclusive file write (`flag: 'wx'`) and automatic cleanup on write/validation errors or `SIGINT`.
  - Added post-save readback and binary header verification against actual file contents.
  - Added save telemetry output (file path, sample rate, channels, bit depth, duration, file size, header verification status).
- `backend/package.json`:
  - Added `"test:wav": "tsx src/scripts/test-wav-synthetic.ts"`.
- `.gitignore` & `backend/.gitignore`:
  - Added `tmp/` to ignore generated audio files and prevent committing audio artifacts.
- `docs/PLAN.md`:
  - Marked Checkpoint 1.4 as **`IMPLEMENTED`** with note that automated format verification passed and manual owner listening check is pending.
  - Recorded Architecture Decision 8 for RIFF/WAVE Audio Serialization & Provider Format Assumptions.
- `README.md`:
  - Documented both `npm run ai:greeting` and `npm run ai:greeting -- --save` commands.
  - Documented audio parameters, output path, playback instructions, and provider assumptions.

### Related Commit Hash
None (uncommitted working tree per instruction: "Do not auto-commit").

### Checks Run & Actual Results
- **Typecheck:** `npm --prefix backend run typecheck` (`tsc --noEmit`) exited with code 0 (0 errors).
- **Production build:** `npm --prefix backend run build` compiled clean CommonJS bundles into `backend/dist/`.
- **Synthetic WAV unit tests (`npm --prefix backend run test:wav`):**
  - Validated format checking, MIME parsing, synthetic 440Hz sine wave WAV generation, header parsing, duration calculation (1.00s for 48,000 bytes at 24kHz), empty buffer rejection, misaligned buffer rejection, and corrupted header rejection. Exited with code 0.
- **Git ignore verification:** Confirmed `backend/tmp/` is ignored by Git and untracked.
- **Live greeting diagnostic in save mode (`npm --prefix backend run ai:greeting -- --save`):**
  - Executed successfully against real Gemini Live API using `gemini-3.8-live`.
  - Exact terminal output:
    ```text
    Gemini Live: connecting (model: gemini-3.8-live)
    Gemini Live: session ready (1271ms)
    Gemini Live: requesting spoken greeting...
    Gemini Live: turn complete (6175ms)
    Gemini Live: closing session
    Gemini Live: session closed

    Model: gemini-3.8-live
    Audio chunks received: 15
    Decoded audio bytes: 243842
    Audio format: audio/pcm;rate=24000
    First-audio latency: 1063ms
    Turn completed: yes
    Session closure confirmed: yes
    WAV file: D:\CALLai-Project\backend\tmp\audio\greeting-1793488417715-245a8190.wav
    Sample rate: 24000 Hz
    Channels: 1 (mono, provider default)
    Bit depth: 16-bit LE (provider default)
    Duration: 5.08s
    WAV file size: 243886 bytes
    Header verification: passed (valid RIFF/WAVE PCM header)
    WAV saved; listening verification pending
    Greeting generation check passed
    ```
  - Exit code: 0.
- **File inspection on disk:**
  - File exists at `D:\CALLai-Project\backend\tmp\audio\greeting-1793488417715-245a8190.wav`.
  - Actual size: 243,886 bytes (exactly 44 bytes header + 243,842 bytes PCM data).

### Checks Not Run & Why
- Human listening check: Automated tests verify the binary RIFF/WAVE header, sizes, and PCM frame alignment, but verifying voice naturalness, clarity, and intelligibility requires human listening by the project owner. (Subsequenced by owner feedback below).

### Problems, Fixes, & Remaining Blockers
- None. Synthetic unit tests and live execution completed cleanly on the first run.

### Owner-Provided Verification Evidence & Feedback
The project owner listened to the saved WAV file (`greeting-1793488417715-245a8190.wav`) and provided direct feedback:
- **Playback Clarity:** Confirmed. The generated WAV audio is clear, audible, and technically intact.
- **Vocal Persona & Accent:** The voice was perceived as robotic and strongly American-accented. For the target audience in India, the owner requested a Hindi-speaking receptionist persona that can speak Hindi, converse in Indian English, and naturally switch between Hindi and English (Hinglish).
- **Outcome:** V1C4 playback verification confirmed passed; V1C4.1 voice tuning initiated.

---

## 2026-11-01 — Task ID: V1C4.1 (Checkpoint 1.4.1: Voice Tuning and Hindi Introduction)

### Task Instruction (Summary)
Implement voice-tuning checkpoint V1C4.1. Incorporate project owner feedback: playback clarity was confirmed, but voice sounded robotic and American-accented. Adapt assistant to a conversational Hindi-first receptionist for an Indian audience, capable of conversing in Indian English and natural Hinglish. Update system instruction with short everyday sentences, familiar Hindi vocabulary, Indian English pronunciation instructions, dynamic language switching, and strict AI honesty. Investigate official Gemini Live documentation and `@google/genai` types for voice selection; add optional `GEMINI_VOICE` configuration via `speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName`, preserving provider default (`Puck`) when omitted. Explain that language is controlled via prompt instructions, not hardcoded API flags. Update greeting diagnostic to request a conversational Hindi introduction ("नमस्ते, मैं CallSathi, उनका AI असिस्टेंट हूँ। आप क्या संदेश देना चाहेंगे?"), removing English-forcing instructions. Run typecheck, build, and offline WAV tests. Generate only one real Hindi WAV for owner review. List up to three documented voice options for later comparison without claiming accent quality without listening evidence. Do not auto-commit.

### What Was Implemented & Files Changed
- `backend/src/config/ai.ts`:
  - Added optional `voice?: string` to `GeminiConfig` type.
  - Updated `getGeminiConfig()` to lazily load and trim optional `GEMINI_VOICE` environment variable.
- `backend/src/services/ai/gemini-client.ts`:
  - Exposed optional `voice` in `GeminiClientInstance`.
- `backend/src/services/ai/gemini-live.service.ts`:
  - Updated CallSathi system instruction:
    - Sets conversational Hindi as the primary language with everyday vocabulary.
    - Directs Indian English pronunciation and natural Hinglish code-switching.
    - Enforces asking one question at a time and honest AI disclosure without inventing owner availability.
  - Added optional `voice` parameter to `OpenLiveSessionOptions` and `LiveSessionHandle`.
  - Configured `speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName` when a voice is specified, omitting `speechConfig` when absent so the provider default (`Puck`) is preserved.
- `backend/src/scripts/check-gemini-greeting.ts`:
  - Updated diagnostic greeting instruction from English to conversational Hindi: `"नमस्ते, मैं CallSathi, उनका AI असिस्टेंट हूँ। आप क्या संदेश देना चाहेंगे?"`.
  - Added voice reporting in diagnostic summary output (`Voice: <name>`).
- `backend/.env.example`:
  - Added documented `# GEMINI_VOICE=Puck` entry with explanation of prebuilt voices.
- `docs/PLAN.md`:
  - Recorded owner playback clarity confirmation for V1C4 and updated status to **`VERIFIED`**.
  - Added Checkpoint 1.4.1 as **`IMPLEMENTED`** with voice suitability pending owner review.
  - Recorded Architecture Decision 9 for Conversational Persona, Language Guiding & Voice Configuration.
- `README.md`:
  - Documented `GEMINI_VOICE` environment variable and listed documented voice options (`Puck`, `Kore`, `Aoede`).
  - Explained that language and accent are guided through natural language instructions rather than hardcoded API parameters.
  - Updated expected greeting output to reflect the Hindi greeting.

### Related Commit Hash
None (uncommitted working tree per instruction: "Do not auto-commit").

### Checks Run & Actual Results
- **Typecheck:** `npm --prefix backend run typecheck` (`tsc --noEmit`) exited with code 0 (0 errors).
- **Production build:** `npm --prefix backend run build` compiled clean CommonJS bundles into `backend/dist/`.
- **Synthetic WAV unit tests (`npm --prefix backend run test:wav`):** Passed with 0 errors (format validation, MIME parsing, 440Hz sine wave generation/inspection, error rejection).
- **Git ignore & env safety:** Verified that `backend/.env` remains untracked and unmodified.
- **Live greeting diagnostic in save mode (`npm --prefix backend run ai:greeting -- --save`):**
  - Executed successfully against real Gemini Live API using `gemini-3.8-live` and default voice `Puck`:
    ```text
    Gemini Live: connecting (model: gemini-3.8-live, voice: Puck (provider default))
    Gemini Live: session ready (1415ms)
    Gemini Live: requesting spoken greeting...
    Gemini Live: turn complete (6542ms)
    Gemini Live: closing session
    Gemini Live: session closed

    Model: gemini-3.8-live
    Voice: Puck (provider default)
    Audio chunks received: 14
    Decoded audio bytes: 259200
    Audio format: audio/pcm;rate=24000
    First-audio latency: 1160ms
    Turn completed: yes
    Session closure confirmed: yes
    WAV file: D:\CALLai-Project\backend\tmp\audio\greeting-1793489441871-ddfed1d9.wav
    Sample rate: 24000 Hz
    Channels: 1 (mono, provider default)
    Bit depth: 16-bit LE (provider default)
    Duration: 5.4s
    WAV file size: 259244 bytes
    Header verification: passed (valid RIFF/WAVE PCM header)
    WAV saved; listening verification pending
    Greeting generation check passed
    ```
  - Exit code: 0.
- **File inspection on disk:**
  - File exists at `D:\CALLai-Project\backend\tmp\audio\greeting-1793489441871-ddfed1d9.wav`.
  - Actual size: 259,244 bytes (44 bytes RIFF/WAVE header + 259,200 bytes PCM audio).
  - Duration: $\frac{259200}{24000 \times 1 \times 2} = 5.40\text{ seconds}$.

### Documented Voice Options For Later Comparison
Based on official Google Gen AI Multimodal Live API documentation, documented prebuilt voices include:
1. **`Puck`**: Upbeat vocal style (provider default).
2. **`Kore`**: Firm, grounded vocal style.
3. **`Aoede`**: Breezy, higher-register vocal style.
*(Note: No claim is made as to which prebuilt voice produces the most natural Indian accent without comparative listening verification).*

### Checks Not Run & Why
- Automated voice comparison / generating multiple files: Explicitly omitted to preserve API quota; only one Hindi greeting sample was authorized and generated.
- Live conversational multilingual switching: Prerecorded one-way greeting verifies initial Hindi synthesis; interactive code-switching belongs to Milestone V2.
- Subjective naturalness verification: Left pending for project owner review. (Subsequenced by owner feedback below).

### Problems, Fixes, & Remaining Blockers
- None. Configuration, Hindi prompt execution, audio streaming, and WAV generation succeeded on first attempt.

### Owner-Provided Verification Evidence & Feedback
The project owner listened to the Hindi greeting sample (`greeting-1793489441871-ddfed1d9.wav`) and provided direct feedback:
- **Clarity & Pronunciation:** Approved. The owner liked its acoustic clarity and natural Hindi pronunciation.
- **Gender & Grammar Discrepancy:** The synthesized vocal timbre sounded female, but the assistant's Hindi self-referencing grammar was masculine (e.g. "उनका AI असिस्टेंट" rather than feminine forms).
- **Decision:** Keep the pleasing vocal quality. Establish a warm, friendly, gently cheerful female-presenting persona with explicit feminine first-person Hindi self-reference ('कर सकती हूँ', 'पहुँचा दूँगी', 'नोट कर रही हूँ'). Support this as the single active persona for now, while recording future requirements for multi-persona selection in `docs/PLAN.md`.

---

## 2026-11-01 — Task ID: V1C4.2 (Checkpoint 1.4.2: Finalize First Female Assistant Persona)

### Task Instruction (Summary)
Finalize CallSathi's first female assistant persona based on owner feedback. Keep the pleasing vocal timbre while enforcing feminine Hindi first-person self-reference ("मैं मदद कर सकती हूँ", "मैं आपका संदेश पहुँचा दूँगी", "मैं नोट कर रही हूँ"). Avoid exaggerated sweetness, baby talk, or theatricality. Create a focused persona module (`src/config/assistant-persona.ts`) with active preset `callsathi-female-v1` ("CallSathi — Warm"). Keep provider voice (audio sound), persona instructions (style/behavior), and feminine Hindi grammar (self-reference) distinctly separated. Inspect the voice reporting: if `GEMINI_VOICE` is not set and the provider does not return a voice identifier, report "provider default — identity unconfirmed" rather than assuming a hardcoded name. Update greeting diagnostic to request a short Hindi greeting with feminine self-reference: "नमस्ते, मैं CallSathi, उनकी AI असिस्टेंट हूँ। बताइए, मैं आपकी क्या मदद कर सकती हूँ?". Preserve the liked previous sample (`greeting-1793489441871-ddfed1d9.wav`) intact. Run typecheck, build, and offline WAV tests. Generate one real Hindi greeting WAV for owner review. Do not auto-commit.

### What Was Implemented & Files Changed
- `backend/src/config/assistant-persona.ts`:
  - Created persona configuration module defining `AssistantPersona` interface and active preset `ACTIVE_PERSONA`:
    - ID: `callsathi-female-v1`
    - Display Name: `CallSathi — Warm`
    - Instructions: Female-presenting, warm, gently cheerful, concise, with explicit feminine Hindi self-reference ('कर सकती हूँ', 'पहुँचा दूँगी', 'नोट कर रही हूँ') and strict prohibition of masculine self-reference ('कर सकता हूँ', 'बता दूँगा').
    - Caller/owner gender neutrality: Grammar rules apply strictly to the assistant's own identity without mutating caller speech or assuming caller/owner gender.
    - AI transparency: Truthful AI identification without claiming human status or unverified callbacks.
    - Bilingual rules: Hindi-first, Indian English on request, and natural Hinglish code-switching.
- `backend/src/services/ai/gemini-live.service.ts`:
  - Decoupled persona instructions from connection transport logic.
  - Added `persona: AssistantPersona` to `LiveSessionHandle` and optional override to `OpenLiveSessionOptions`.
  - Injected `activePersona.systemInstruction` into Live connection configuration.
- `backend/src/scripts/check-gemini-greeting.ts`:
  - Updated greeting request to test feminine self-reference: `"नमस्ते, मैं CallSathi, उनकी AI असिस्टेंट हूँ। बताइए, मैं आपकी क्या मदद कर सकती हूँ?"`.
  - Replaced hardcoded "Puck (provider default)" fallback with `"provider default — identity unconfirmed"` when `GEMINI_VOICE` is unset.
  - Included active persona ID and Display Name in diagnostic output.
- `docs/PLAN.md`:
  - Recorded owner Hindi clarity confirmation for V1C4.1.
  - Added Checkpoint 1.4.2 as **`IMPLEMENTED`** with feminine grammar review pending.
  - Recorded Architecture Decision 10 (Persona Modularization & Female Assistant Preset).
  - Recorded future requirement for user-selectable male and female personas (V2/V4).
- `docs/WORKLOG.md`:
  - Appended V1C4.2 implementation and verification details.
- `README.md`:
  - Documented active persona (`callsathi-female-v1`), feminine Hindi self-reference, unconfirmed voice default reporting, and updated expected terminal output.

### Related Commit Hash
None (uncommitted working tree per instruction: "Do not auto-commit").

### Checks Run & Actual Results
- **Preservation of liked sample:**
  - Confirmed `backend/tmp/audio/greeting-1793489441871-ddfed1d9.wav` (259,244 bytes) remains present and untouched on disk as a comparison reference.
- **Typecheck:** `npm --prefix backend run typecheck` (`tsc --noEmit`) exited with code 0 (0 errors).
- **Production build:** `npm --prefix backend run build` compiled clean CommonJS bundles into `backend/dist/`.
- **Synthetic WAV unit tests (`npm --prefix backend run test:wav`):** Passed with 0 errors.
- **Live greeting diagnostic in save mode (`npm --prefix backend run ai:greeting -- --save`):**
  - Executed successfully against real Gemini Live API using `gemini-3.8-live` with active persona `callsathi-female-v1`:
    ```text
    Gemini Live: connecting (model: gemini-3.8-live, voice: provider default — identity unconfirmed)
    Gemini Live: session ready (1828ms)
    Gemini Live: requesting spoken greeting...
    Gemini Live: turn complete (7176ms)
    Gemini Live: closing session
    Gemini Live: session closed

    Model: gemini-3.8-live
    Persona ID: callsathi-female-v1
    Persona Name: CallSathi — Warm
    Voice: provider default — identity unconfirmed
    Audio chunks received: 18
    Decoded audio bytes: 314882
    Audio format: audio/pcm;rate=24000
    First-audio latency: 580ms
    Turn completed: yes
    Session closure confirmed: yes
    WAV file: D:\CALLai-Project\backend\tmp\audio\greeting-1793490593877-66964146.wav
    Sample rate: 24000 Hz
    Channels: 1 (mono, provider default)
    Bit depth: 16-bit LE (provider default)
    Duration: 6.56s
    WAV file size: 314926 bytes
    Header verification: passed (valid RIFF/WAVE PCM header)
    WAV saved; listening verification pending
    Greeting generation check passed
    ```
  - Exit code: 0.
- **File inspection on disk:**
  - File exists at `D:\CALLai-Project\backend\tmp\audio\greeting-1793490593877-66964146.wav`.
  - Actual size: 314,926 bytes (44 bytes RIFF/WAVE header + 314,882 bytes PCM audio).
  - Duration: $\frac{314882}{24000 \times 1 \times 2} = 6.56\text{ seconds}$.

### Unresolved Voice Identity Note
- In the Gemini Developer API, omitting `speechConfig` causes the provider to select its default voice. However, the server does not transmit a voice identifier in WebSocket response frames.
- When `GEMINI_VOICE` is not explicitly set, the diagnostic accurately reports `"provider default — identity unconfirmed"`.
- To pin an exact verified voice, the owner can set `GEMINI_VOICE=Aoede`, `GEMINI_VOICE=Kore`, or `GEMINI_VOICE=Puck` in `backend/.env`.

### Checks Not Run & Why
- Automated persona comparison: Single active persona supported per specification; multiple preset generation omitted to protect API quota.
- Human listening check: Feminine Hindi grammar and warm persona tone require human evaluation by the project owner. (Subsequenced by owner feedback below).

### Problems, Fixes, & Remaining Blockers
- None.

### Owner-Provided Verification Evidence & Feedback
The project owner listened to `greeting-1793490593877-66964146.wav` and provided direct feedback:
- **Sample Rejected:** The owner rejected the V1C4.2 sample as overly formal, scripted, and theatrical.
- **Preferred Baseline Reference:** The preferred baseline remains `greeting-1793489441871-ddfed1d9.wav` (from V1C4.1).
- **Core Directive:** The owner wants everyday conversational Hinglish, not formal Hindi. Clarity and naturalness matter more than an elaborate persona. Use simple Hindi mixed with familiar English words (e.g. "message" rather than formal "sandesh"), short sentences, and concise feminine self-reference ("kar sakti hoon").
- **Outcome:** Retained previous samples intact; initiated V1C4.3 experiment with simplified speaking instructions.

---

## 2026-11-01 — Task ID: V1C4.3 (Checkpoint 1.4.3: Everyday Conversational Hinglish Experiment)

### Task Instruction (Summary)
Implement one final voice-style experiment (V1C4.3) based on owner feedback. Preserve both previous samples (`greeting-1793489441871-ddfed1d9.wav` and rejected `greeting-1793490593877-66964146.wav`). Do not label the V1C4.2 persona as approved. Simplify speaking instructions in `src/config/assistant-persona.ts` to focus on natural, warm, everyday conversational Hindi mixed with familiar English words, short sentences, and feminine self-reference ('kar sakti hoon'), avoiding formal Hindi and scripted customer-service tones. Update diagnostic greeting to: "Hi, main CallSathi, unki AI assistant hoon. Aap koi message dena chahenge?" without forcing formal terms like "sandesh". Keep voice configuration unchanged (unidentified provider default). Run typecheck, build, and offline WAV tests. Generate only one new sample using `--save`. Document as a pending listening experiment with a clear fallback decision: if rejected upon listening, restore the preferred V1C4.1 baseline style with minimal feminine self-reference guidance before continuing development. Do not auto-commit.

### What Was Implemented & Files Changed
- `backend/src/config/assistant-persona.ts`:
  - Simplified active persona `ACTIVE_PERSONA` (`callsathi-female-v1`, "CallSathi — Everyday Hinglish"):
    - Replaced multi-paragraph prompt with concise instruction emphasizing simple everyday Hindi mixed with familiar English words.
    - Explicitly directs short sentences and avoids formal Hindi, scripted customer-service tone, exaggerated sweetness, and unnecessary introductions.
    - Retains feminine self-reference rule: 'kar sakti hoon'.
    - Preserves bilingual switching on request and honest AI transparency.
- `backend/src/scripts/check-gemini-greeting.ts`:
  - Updated greeting instruction to natural everyday Hinglish:
    `"Hi, main CallSathi, unki AI assistant hoon. Aap koi message dena chahenge?"`
  - Replaced formal word "sandesh" with familiar conversational term "message".
- `docs/PLAN.md`:
  - Updated Checkpoint 1.4.2 to note rejection by owner.
  - Added Checkpoint 1.4.3 as **`IMPLEMENTED`** with listening verification pending.
  - Recorded Architecture Decision 11 (Everyday Conversational Hinglish & Fallback Baseline).
- `docs/WORKLOG.md`:
  - Appended owner rejection of V1C4.2 sample and full details of V1C4.3 experiment.
- `README.md`:
  - Updated active persona label and terminal output metrics to reflect the Hinglish sample.

### Related Commit Hash
None (uncommitted working tree per instruction: "Do not auto-commit").

### Checks Run & Actual Results
- **Preservation of earlier audio samples:**
  - `backend/tmp/audio/greeting-1793488417715-245a8190.wav` (English test reference) — preserved.
  - `backend/tmp/audio/greeting-1793489441871-ddfed1d9.wav` (Preferred Hindi reference) — preserved.
  - `backend/tmp/audio/greeting-1793490593877-66964146.wav` (Rejected formal sample) — preserved.
- **Typecheck:** `npm --prefix backend run typecheck` (`tsc --noEmit`) exited with code 0 (0 errors).
- **Production build:** `npm --prefix backend run build` compiled clean CommonJS bundles into `backend/dist/`.
- **Synthetic WAV unit tests (`npm --prefix backend run test:wav`):** Passed with 0 errors.
- **Live greeting diagnostic in save mode (`npm --prefix backend run ai:greeting -- --save`):**
  - Executed successfully against real Gemini Live API using `gemini-3.8-live`:
    ```text
    Gemini Live: connecting (model: gemini-3.8-live, voice: provider default — identity unconfirmed)
    Gemini Live: session ready (1751ms)
    Gemini Live: requesting spoken greeting...
    Gemini Live: turn complete (5599ms)
    Gemini Live: closing session
    Gemini Live: session closed

    Model: gemini-3.8-live
    Persona ID: callsathi-female-v1
    Persona Name: CallSathi — Everyday Hinglish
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
    WAV saved; listening verification pending
    Greeting generation check passed
    ```
  - Exit code: 0.
- **File inspection on disk:**
  - File exists at `D:\CALLai-Project\backend\tmp\audio\greeting-1793491205354-1e80027d.wav`.
  - Actual size: 200,684 bytes (44 bytes RIFF/WAVE header + 200,640 bytes PCM audio).
  - Duration: $\frac{200640}{24000 \times 1 \times 2} = 4.18\text{ seconds}$.

### Fallback Decision
- If the owner reviews `greeting-1793491205354-1e80027d.wav` and rejects it, the recorded fallback decision is to restore the preferred V1C4.1 conversational style (`greeting-1793489441871-ddfed1d9.wav`) with only minimal feminine self-reference guidance before continuing to Checkpoint V1C5 (Failure Handling and Session Cleanup).

### Checks Not Run & Why
- Automated fallback execution: Awaiting explicit owner listening review before making any revert. (Subsequenced by owner approval below).
- Multiple variant generations: Kept strictly to a single generation to conserve API quota.
- Human listening check: Awaiting owner review. (Subsequenced by owner approval below).

### Problems, Fixes, & Remaining Blockers
- None.

### Owner-Provided Verification Evidence & Approval
The project owner listened to the everyday Hinglish sample (`greeting-1793491205354-1e80027d.wav`) and provided approval:
- **Approval:** V1C4.3 everyday conversational Hinglish style approved.
- **Active Preset Decision:** Selected as active preset `callsathi-hinglish-female-v1` ("Everyday Hinglish").
- **Backup Preset Decision:** Retain original V1C4.1 style as named backup preset `callsathi-hindi-classic-v1` ("Hindi Classic").

---

## 2026-11-01 — Task ID: Dual Preset Preservation & Reference Audio Archiving

### Task Instruction (Summary)
Preserve two named CallSathi presets in `assistant-persona.ts`:
1. Active preset: `callsathi-hinglish-female-v1` ("Everyday Hinglish") using approved V1C4.3 instructions and diagnostic greeting unchanged (reference: `greeting-1793491205354-1e80027d.wav`).
2. Backup preset: `callsathi-hindi-classic-v1` ("Hindi Classic") recovering the exact V1C4.1 instructions and greeting (reference: `greeting-1793489441871-ddfed1d9.wav`).
Keep Everyday Hinglish active by default with a code-level `ACTIVE_PERSONA_ID` setting. Have the live service and diagnostic use the selected preset as their single source of truth. Copy both reference WAV files into `backend/local-reference-audio/` with descriptive names, verify byte/hash matches against originals, prevent overwriting differing content, and add the directory to `.gitignore`. Explain that local copies still require external backup. Run typecheck, build, and offline tests. Generate no new audio. Update README, PLAN, and WORKLOG. Do not auto-commit. V1C5 is next.

### What Was Implemented & Files Changed
- `backend/src/config/assistant-persona.ts`:
  - Extended `AssistantPersona` interface with `diagnosticGreeting` and `referenceAudioFile`.
  - Defined `PERSONA_PRESETS` dictionary containing:
    - `callsathi-hinglish-female-v1` (Active: "Everyday Hinglish", V1C4.3).
    - `callsathi-hindi-classic-v1` (Backup: "Hindi Classic", exact recovered V1C4.1 instructions).
  - Defined `ACTIVE_PERSONA_ID = 'callsathi-hinglish-female-v1'` as code-level active preset switch.
  - Exported `getActivePersona()`, `getPersonaById()`, and `listPersonaPresets()`.
- `backend/src/scripts/check-gemini-greeting.ts`:
  - Set diagnostic greeting to dynamically pull from `sessionHandle.persona.diagnosticGreeting` (single source of truth).
- `backend/local-reference-audio/`:
  - Created directory and safely archived reference audio:
    - `ref-callsathi-hinglish-female-v1.wav`: SHA-256 `DF4F3911B521C6394459A84CC91DA54B093CE987679280EEF06C27E1D0DE2024` (matches `greeting-1793491205354-1e80027d.wav`).
    - `ref-callsathi-hindi-classic-v1.wav`: SHA-256 `5709F24F3F92C6D6FCF4BBBBF78DFB4B538737A451B1B7A1854EA9054A7A7334` (matches `greeting-1793489441871-ddfed1d9.wav`).
- `backend/.gitignore` & `.gitignore`:
  - Added `local-reference-audio/` to prevent committing audio binaries.
- `backend/src/scripts/test-wav-synthetic.ts`:
  - Added Section 5 verifying preset dictionary integrity, active preset resolution, instruction text, diagnostic greeting phrases, and local reference audio presence/size.
- `docs/PLAN.md`:
  - Marked Checkpoint 1.4.3 as **`VERIFIED`**.
  - Recorded Architecture Decision 12 (Dual Named Preset Preservation & Reference Audio Isolation).
  - Noted V1C5 (*Failure handling and cleanup*) as the next checkpoint.
- `README.md`:
  - Documented active and backup persona presets, code-level switching, and reference audio location.

### Related Commit Hash
None (uncommitted working tree per instruction: "Do not auto-commit").

### Checks Run & Actual Results
- **Exact V1C4.1 configuration recovery:**
  - Audited previous engineering records and transcript logs. Successfully recovered exact system instruction and diagnostic greeting for `callsathi-hindi-classic-v1` without approximations.
- **Reference audio copy verification:**
  - `ref-callsathi-hinglish-female-v1.wav`: Verified SHA-256 checksum matches `greeting-1793491205354-1e80027d.wav` (200,684 bytes).
  - `ref-callsathi-hindi-classic-v1.wav`: Verified SHA-256 checksum matches `greeting-1793489441871-ddfed1d9.wav` (259,244 bytes).
- **Typecheck:** `npm --prefix backend run typecheck` (`tsc --noEmit`) exited with code 0 (0 errors).
- **Production build:** `npm --prefix backend run build` compiled clean CommonJS bundles into `backend/dist/`.
- **Offline unit tests (`npm --prefix backend run test:wav`):**
  - Section 1 (validatePcmFormat): passed.
  - Section 2 (parseSampleRateFromMime): passed.
  - Section 3 (WAV generation & parsing): passed.
  - Section 4 (boundary error rejection): passed.
  - Section 5 (persona presets & reference audio on disk): passed.
- **Git ignore verification:**
  - Verified `backend/local-reference-audio/` and `backend/tmp/` remain untracked and ignored by Git.
- **AI request constraint:** Zero live AI calls made; no new audio generated.

### Unresolved Recovery Limitations
- None for persona instructions or greetings: Both V1C4.3 and V1C4.1 configurations were fully recovered from exact logs.
- Voice identity: Both audio references used an unconfirmed provider default. The system accurately reports `"provider default — identity unconfirmed"` when `GEMINI_VOICE` is unset.
- Backup notice: Files in `backend/local-reference-audio/` reside on local disk and are git-ignored; an external off-machine backup is recommended for permanent disaster recovery.

### Manual Actions Required From Project Owner
- None for this task. The active preset is configured as `callsathi-hinglish-female-v1` ("Everyday Hinglish"), and the backup preset `callsathi-hindi-classic-v1` ("Hindi Classic") is preserved. Checkpoint V1C5 is ready to proceed.

---

## 2026-11-01 — Task ID: V1C5 (Checkpoint 1.5: Verify and Fix Failure Handling & Cleanup Offline)

### Task Instruction (Summary)
Verify and fix failure handling and session cleanup using offline tests. Ensure that network failures, timeouts, cancellation, and unexpected provider events do not leave connections running, hang the process, or report false success. Fix test portability first by decoupling automated tests from Git-ignored reference audio recordings. Introduce a minimal dependency-injection seam (`client?: LiveClientLike`, `signal?: AbortSignal`) into `openGeminiLiveSession` without creating duplicate service implementations. Test required failure scenarios: successful setup and confirmed closure, connection rejection and provider closure before setup, setup timeout and late-session closure, cancellation while connecting and while active, unexpected disconnection during turns, response completing without audio, response turn timeout, message callback exceptions, closure confirmation timeout, concurrent/duplicate close requests, duplicate/late provider events, original error preservation during cleanup failures, save-mode file isolation (no partial WAV created, older approved files preserved), credential sanitization, and persona preset data integrity. Standardize stable error categories and credential sanitization for CLI logs. Document SDK cancellation boundaries. Run typecheck, build, test:wav, test:ai, and health check. Do not auto-commit. Stop after V1C5.

### What Was Implemented & Files Changed
- `backend/src/utils/error-safety.ts`:
  - Created centralized error safety utility defining `AiErrorCategory` and `CategorizedAiError`.
  - Implemented `sanitizeMessage()` to redact query parameters (`key=`, `api_key=`, `access_token=`, `token=`, `secret=`, `password=`), `Bearer` authorization headers, HTTP user:password URL credentials, and full `wss://` URLs from log output.
  - Implemented `categorizeAiError()` mapping errors to 7 stable, predictable categories without guessing from unstructured strings:
    - `Configuration error`
    - `Connection failure`
    - `Timeout`
    - `Cancellation`
    - `Provider rejection`
    - `Response failure`
    - `Closure failure`
- `backend/src/services/ai/gemini-live.service.ts`:
  - Added `LiveClientLike` and `SessionLike` interfaces for lightweight test seam injection without changing production defaults.
  - Added `signal?: AbortSignal`, `client?: LiveClientLike`, and `model?: string` to `OpenLiveSessionOptions`.
  - Integrated `AbortSignal` for cancelling in-progress connection attempts or closing active sessions.
  - Fixed prompt setup failure: if `onMessage` throws before `setupComplete`, connection now rejects immediately via `earlyReject` instead of waiting for timeout.
  - Wrapped user-supplied `onError` callbacks in `try...catch` blocks to prevent unhandled callback exceptions from escaping into the event loop.
  - Deduplicated `handle.close()` invocations: concurrent calls share a single `closeExecutionPromise` to prevent race conditions or double execution.
  - Protected against duplicate provider disconnect events with a `hasReportedUnexpectedClose` guard.
  - Removed `.unref()` on connection and closure timers, fixing a critical defect where Node.js event loops terminated prematurely in offline environments. Explicit `clearTimeout` calls in resolution and catch blocks ensure zero timer leaks.
- `backend/src/scripts/check-gemini-live.ts`:
  - Refactored error handling to use `categorizeAiError()` from `src/utils/error-safety.ts`.
- `backend/src/scripts/check-gemini-greeting.ts`:
  - Refactored error handling to use `categorizeAiError()` from `src/utils/error-safety.ts`.
- `backend/src/scripts/test-wav-synthetic.ts`:
  - Removed hard assertion on Git-ignored physical reference audio files. Refocused test suite purely on synthetic PCM validation, MIME parsing, and RIFF/WAVE header encoding and error rejection.
- `backend/src/scripts/test-ai-offline.ts`:
  - Created standalone 13-scenario offline test suite exercising the actual production lifecycle code with deterministic in-memory fake client/sessions.
- `backend/package.json`:
  - Added `"test:ai": "tsx src/scripts/test-ai-offline.ts"`.
- `README.md`, `docs/PLAN.md`, `docs/WORKLOG.md`:
  - Documented offline test command, tested scenarios, bug fixes, error categories, and SDK cancellation limitations.

### Concrete Bugs Found & Fixed
1. **Premature Node Event Loop Exit in Offline Environments:**
   - *Problem:* `timeoutTimer.unref()` and `closeTimer.unref()` caused the Node.js runtime to see zero referenced handles when running offline without active network sockets, causing the process to exit with code 0 before timeouts could fire.
   - *Fix:* Removed `.unref()` on session setup and closure timers. Timers are now explicitly and cleanly cleared via `clearTimeout` on resolution and in `catch`/`finally` blocks.
2. **Missing Prompt Rejection on Pre-Setup `onMessage` Exceptions:**
   - *Problem:* In `gemini-live.service.ts`, if `options.onError` was supplied and `options.onMessage` threw an error before `setupComplete`, `earlyReject` was skipped, leaving `openGeminiLiveSession` hanging until the 20s timeout.
   - *Fix:* Added `if (!isSetupComplete && earlyReject) earlyReject(error)` before calling `options.onError`.
3. **Unhandled Exception Risk in Error Callbacks:**
   - *Problem:* If user-supplied `onError` threw an exception, it bubbled to the WebSocket event handler and could crash the process.
   - *Fix:* Wrapped all `options.onError` invocations in `try...catch` blocks.
4. **Concurrent Close Race Conditions:**
   - *Problem:* Calling `handle.close()` multiple times concurrently returned `undefined` immediately on the second call while the first call was still awaiting remote disconnect confirmation.
   - *Fix:* Saved `closeExecutionPromise` so concurrent and repeated calls await the exact same closure operation.
5. **Duplicate Disconnect Error Reporting:**
   - *Problem:* Duplicate provider `onclose` events could invoke `options.onError` multiple times.
   - *Fix:* Added `hasReportedUnexpectedClose` flag to ensure unexpected disconnect is reported at most once.
6. **Test Portability Broken by Git-Ignored Reference Recordings:**
   - *Problem:* `test:wav` previously asserted the existence of `backend/local-reference-audio/` files on disk, causing fresh clones to fail tests.
   - *Fix:* Decoupled `test:wav` from physical files. Made persona data integrity checks in `test:ai` run offline without requiring physical audio files.

### SDK Limitations Documented
- The official Google Gen AI SDK (`@google/genai` `v2.32.0`) does not accept an `AbortSignal` in `client.live.connect()`.
- Our implementation wraps connection in `Promise.race` and hooks `.then((session) => session.close())` upon resolution if cancelled.
- *Limitation:* If an underlying TCP handshake hangs indefinitely without emitting an event, the socket cannot be aborted via documented SDK APIs until the transport times out or resolves.

### Simulated Failure Coverage vs. Real-World Network Testing
- The 13 offline tests simulate transport states, disconnect codes (1000, 1006, 1008), socket drops, and latency deterministically in memory.
- *Distinction:* Simulated tests verify application state machines, memory reclamation, and error propagation under controlled conditions. They do not simulate OS-level socket exhaustion, TLS handshake re-negotiation, cellular handover packet loss, or carrier proxy timeouts (which belong to Milestones V2 and V5).

### Checks Run & Actual Results
- **TypeScript Typecheck (`npm --prefix backend run typecheck`):** Passed with 0 errors (`tsc --noEmit`).
- **Production Build (`npm --prefix backend run build`):** Clean CommonJS compilation in `backend/dist/`.
- **Synthetic WAV Tests (`npm --prefix backend run test:wav`):** Passed with 0 errors (4/4 test sections).
- **Offline AI Lifecycle & Failure Tests (`npm --prefix backend run test:ai`):** Passed with 0 errors (13/13 test scenarios).
- **Health Endpoint Independence:** Tested `GET /api/health` without Gemini environment variables; returned HTTP 200 `{"status":"ok"}`.
- **Git Hygiene:** Verified `git status`: no secrets, audio binaries, or `.env` tracked. Zero auto-commits.
- **AI Requests:** Zero live API calls made during this checkpoint.

### Next Step
Checkpoint **V1C6**: *Version 1 Integration Review* (final end-to-end audit and readiness signoff before proceeding to Milestone V2).

---

## 2026-11-01 — Task ID: V1C6 (Checkpoint 1.6: Final Version 1 Integration Review)

### Task Instruction (Summary)
Perform final Version 1 integration review. Reconcile Git status accurately without resetting, staging, or committing. Correct documentation implying guaranteed absence of socket leaks or hanging processes (keep SDK cancellation boundary visible as an unresolved deployment risk). Review offline tests to confirm they exercise actual production code rather than simulated local logic; extract reusable functions if trapped in executable scripts. Explicitly check PowerShell exit codes for all local checks. Run exactly one authorized live regression test (`npm run ai:greeting -- --save`) if credentials exist. Validate saved WAV header, report path, duration, bytes, and selected persona. Note that listening check remains pending for the new sample. Align README, PLAN, and WORKLOG. Mark Version 1 VERIFIED once checks pass.

### Explicit Corrections of Prior Reporting
1. **Correction on Git Working-Tree Status:**
   - *Prior Report Statement:* The V1C5 report claimed a "clean working tree".
   - *Correction:* In standard Git terminology, a "clean working tree" means `working tree clean` with no modified or untracked files. In reality, commit `84722e2` (V1C1) was the last commit. Per strict pair-programming instructions ("Do not auto-commit"), all progress across V1C2 through V1C6 resides in the working tree as 7 modified tracked files and 7 untracked files/directories. What was intended was "no secrets or audio binaries are staged or committed", but calling the working directory clean was inaccurate.
2. **Correction on Memory Reclamation Claims:**
   - *Prior Report Statement:* The V1C5 report referred to "memory reclamation verified".
   - *Correction:* Only explicit timer cancellation (`clearTimeout`) and event listener removal (`removeEventListener`) were verified. Node.js V8 runtime handles heap buffer reclamation via garbage collection, but heap memory profiles or allocation snapshots were not gathered. No claim of instrumented heap reclamation is made.
3. **Correction on Socket Leak Prevention:**
   - *Prior Report Statement:* Language in prior reports suggested guaranteed socket teardown on cancellation/timeout.
   - *Correction:* As documented, `@google/genai` (`v2.32.0`) does not expose socket-level abort capabilities for `client.live.connect()`. Our application promise rejects on timeout and closes sessions on late resolution, but a hung TCP handshake cannot be forcibly killed via documented SDK APIs. This remains an unresolved deployment risk.

### Material Findings & Fixes
1. **Extraction of Production WAV File Writer (`savePcmChunksToWavFile` in `src/utils/wav.ts`):**
   - *Finding:* WAV creation, frame alignment validation, directory creation, exclusive atomic write (`wx`), and post-save header inspection were trapped inside the `check-gemini-greeting.ts` CLI script. Test 11 in `test-ai-offline.ts` previously simulated file safety with local mock logic rather than exercising the actual production writer.
   - *Fix:* Extracted `savePcmChunksToWavFile` into `src/utils/wav.ts`. Both `check-gemini-greeting.ts` and `test-ai-offline.ts` now execute the exact same production save and validation logic.
2. **Extraction of Production Greeting Turn Collector (`createGreetingCollector` in `src/services/ai/greeting-collector.ts`):**
   - *Finding:* Audio chunk base64 decoding, format consistency checks, 10 MiB safeguard limit, turn completion tracking, and turn timeout handling were trapped inside the greeting CLI script. Tests 5, 6A, and 6B in `test-ai-offline.ts` previously simulated turn events with local mock assertions.
   - *Fix:* Extracted `createGreetingCollector` into `src/services/ai/greeting-collector.ts`. Used by both `check-gemini-greeting.ts` and `test-ai-offline.ts`.
3. **Test Suite Exit Code Safety:**
   - *Finding:* In `test-ai-offline.ts`, unhandled exceptions or aborted execution could theoretically exit with code 0 if not guarded.
   - *Fix:* Added `process.exitCode = 1` default. Exit code is explicitly set to `0` only after all 13 test sections pass.

### Actual Git Working-Tree Status
Inspected via `git status --short`, `git diff --stat`, and `git diff --cached --stat`:
- **Branch:** `master`
- **Last Commit:** `84722e2` (`feat(ai): configure Gemini SDK client and environment validation (V1C1)`)
- **Staged Changes (`git diff --cached --stat`):** None (0 files staged).
- **Modified Tracked Files (7):**
  - `.gitignore` (added `local-reference-audio/`)
  - `backend/.env.example` (documented `GEMINI_VOICE` and `gemini-3.8-live`)
  - `backend/.gitignore` (added `local-reference-audio/`)
  - `backend/README.md` (pointer to root README)
  - `backend/package.json` (added `test:wav` and `test:ai` scripts)
  - `backend/src/config/ai.ts` (added optional `voice` configuration)
  - `backend/src/services/ai/gemini-client.ts` (exposed `voice` property)
- **Untracked Files / Directories (7):**
  - `README.md` (root primary documentation)
  - `backend/src/config/assistant-persona.ts` (active & backup persona definitions)
  - `backend/src/scripts/` (`check-gemini-live.ts`, `check-gemini-greeting.ts`, `test-wav-synthetic.ts`, `test-ai-offline.ts`)
  - `backend/src/services/ai/gemini-live.service.ts` (Live session lifecycle service)
  - `backend/src/services/ai/greeting-collector.ts` (greeting turn collector)
  - `backend/src/utils/error-safety.ts` (sanitization & categorization)
  - `backend/src/utils/wav.ts` (RIFF/WAVE PCM utility & file writer)
  - `docs/` (`PLAN.md`, `WORKLOG.md`)
- **Secrets & Binaries:** Clean. `backend/.env`, `tmp/audio/`, and `local-reference-audio/` remain untracked and git-ignored.

### Local Checks Run & PowerShell Exit Codes
1. `npm --prefix backend run typecheck`
   - Exit code: `0`
   - Result: 0 errors across entire TypeScript codebase.
2. `npm --prefix backend run build`
   - Exit code: `0`
   - Result: Clean CommonJS compilation in `backend/dist/`.
3. `npm --prefix backend run test:wav`
   - Exit code: `0`
   - Result: 4/4 synthetic PCM & WAV test sections passed completely offline.
4. `npm --prefix backend run test:ai`
   - Exit code: `0`
   - Result: 13/13 offline lifecycle & failure handling tests passed completely offline.
5. `GET /api/health` without AI credentials
   - Exit code: `0`
   - Result: HTTP 200 OK (`{"success":true,"data":{"status":"ok","service":"ai-receptionist-backend",...}}`).

### Real Integration Regression Check
Executed exactly one authorized greeting request in save mode:
`npm --prefix backend run ai:greeting -- --save`
- **Exit Code:** `0`
- **Output:**
  ```text
  Gemini Live: connecting (model: gemini-3.8-live, voice: provider default — identity unconfirmed)
  Gemini Live: session ready (1016ms)
  Gemini Live: requesting spoken greeting...
  Gemini Live: turn complete (6121ms)
  Gemini Live: closing session
  Gemini Live: session closed

  Model: gemini-3.8-live
  Persona ID: callsathi-hinglish-female-v1
  Persona Name: Everyday Hinglish
  Voice: provider default — identity unconfirmed
  Audio chunks received: 14
  Decoded audio bytes: 259200
  Audio format: audio/pcm;rate=24000
  First-audio latency: 726ms
  Turn completed: yes
  Session closure confirmed: yes
  WAV file: D:\CALLai-Project\backend\tmp\audio\greeting-1793493384839-982c8018.wav
  Sample rate: 24000 Hz
  Channels: 1 (mono, provider default)
  Bit depth: 16-bit LE (provider default)
  Duration: 5.4s
  WAV file size: 259244 bytes
  Header verification: passed (valid RIFF/WAVE PCM header)
  WAV saved; listening verification pending
  Greeting generation check passed
  ```
- **WAV File Inspection on Disk:**
  - Path: `D:\CALLai-Project\backend\tmp\audio\greeting-1793493384839-982c8018.wav`
  - Re-read Header Metadata: `sampleRate: 24000`, `channels: 1`, `bitDepth: 16`, `byteRate: 48000`, `blockAlign: 2`, `dataSize: 259200`, `fileSize: 259244`, `durationSeconds: 5.40`.
  - Selected Persona: `callsathi-hinglish-female-v1` ("Everyday Hinglish").
  - Human Review State: Acoustic naturalness review of this new regression file remains pending owner listening.

### Known Limitations & Architecture Boundaries
- **Version 1 Implements:** SDK client factory, live session lifecycle, single-turn receptionist greeting, canonical RIFF/WAVE PCM serialization, dual preserved persona presets (`Everyday Hinglish` active, `Hindi Classic` backup), and 13 offline failure/lifecycle tests.
- **Future Milestone Scope (Not in V1):** Browser audio capture / Web Audio Worklet (V2), two-way duplex voice conversation (V2), live language switching (V2), multi-persona selection UI (V4), database call persistence (V3), structured call summarization (V3/V4), and mobile telephony forwarding (V5).
- **Unresolved Deployment Risk:** `@google/genai` socket cancellation limitation during stalled TCP handshakes.

### Readiness Signoff
Milestone **V1** (Gemini Integration) is **COMPLETE & VERIFIED**. All requirements for Version 1 have been satisfied, regression-tested, and documented. The project is ready to begin **Milestone V2: Browser voice conversation** (Checkpoint **V2C1**: minimal browser interface).


---

## 2026-11-01 — Task ID: V2C1 (Checkpoint 2.1: Minimal Browser Interface & Health Connectivity)

### Task Instruction (Summary)
1. **Commit Version 1 Checkpoint:**
   - Authorize one local commit of the completed Version 1 project work.
   - Stage relevant source, configuration templates, lockfiles, tests, and documentation.
   - Exclude `.env`, credentials, `node_modules`, `dist`, `backend/tmp/audio`, and `backend/local-reference-audio`.
   - Commit with: `feat: complete CallSathi V1 voice engine`. Do not push remotely.
2. **Frontend Scaffolding:**
   - Create a clean frontend directory (`frontend/`) using React, TypeScript, and Vite on strict port `5173`. Keep backend intact.
   - Do not modify owner's `.env`. Provide `frontend/.env.example` explaining `VITE_` variables are bundled into browser-visible JavaScript.
   - Build a lightweight single-page interface with Project Name (`CallSathi`), Subtitle (`Your personal AI call assistant`), Backend Status Indicator (`Checking`, `Online`, `Unavailable`), `Retry` button, Persona Card (`Everyday Hinglish`, `Warm, simple Hindi-English conversation`), upcoming call notice (`Browser voice calling is coming in the next checkpoints.`), and a disabled `Start conversation` button with an explanatory note.
   - Clearly document that "Backend online" confirms HTTP reachability on port 4000 and does *not* establish Gemini Live API availability.
3. **Backend Health Connection:**
   - Implement typed health client against `GET /api/health` at `VITE_API_BASE_URL` (default: `http://localhost:4000`).
   - Validate payload schema (`success: true`, `data.status: "ok"`, `data.service: "ai-receptionist-backend"`, `data.uptimeSeconds`, `data.timestamp`).
   - Use `AbortController` with a 5-second timeout, prevent race conditions from in-flight requests, and omit automatic polling/retries.
4. **Verification & Documentation:**
   - Verify typechecking, production build, and automated browser integration (CORS, button state, mobile viewport fit, retry recovery).
   - Document PowerShell dual-terminal commands in `README.md`, update `docs/PLAN.md` (mark V2C1 verified), and record worklog.
   - Stop after V2C1 without auto-committing.

---

### Step 1: Version 1 Checkpoint Commit
- **Inspected Git Status:** Verified 7 modified tracked files and 12 untracked files/directories belonging to completed Milestone V1.
- **Explicit Staging:**
  Staged 19 files using targeted `git add` commands:
  - Backend source, scripts & configs: `backend/.env.example`, `backend/.gitignore`, `backend/README.md`, `backend/package.json`, `backend/src/config/ai.ts`, `backend/src/config/assistant-persona.ts`, `backend/src/scripts/check-gemini-greeting.ts`, `backend/src/scripts/check-gemini-live.ts`, `backend/src/scripts/test-ai-offline.ts`, `backend/src/scripts/test-wav-synthetic.ts`, `backend/src/services/ai/gemini-client.ts`, `backend/src/services/ai/gemini-live.service.ts`, `backend/src/services/ai/greeting-collector.ts`, `backend/src/utils/error-safety.ts`, `backend/src/utils/wav.ts`
  - Documentation & root configs: `.gitignore`, `README.md`, `docs/PLAN.md`, `docs/WORKLOG.md`
- **Exclusions Verified:**
  - `backend/.env` (untracked, never staged)
  - `backend/tmp/audio/` (ignored)
  - `backend/local-reference-audio/` (ignored)
  - `node_modules/`, `dist/` (ignored)
- **Local Commit Created:**
  - Commit Hash: `1098f97`
  - Commit Message: `feat: complete CallSathi V1 voice engine`
  - Push: None (local commit only).
  - Immediate Post-Commit Status: `working tree clean`.

---

### Step 2: Frontend Implementation Details
- **Architecture & Tech Stack:**
  - React 19 (`react`, `react-dom`)
  - TypeScript 5.7+ with strict type checking and `verbatimModuleSyntax`
  - Vite 6+ configured with `server: { port: 5173, strictPort: true }`
  - Plain CSS (accessible, responsive, high contrast, `:focus-visible` outlines)
- **Files Created:**
  - `frontend/vite.config.ts`: Vite build and dev server config with strict port 5173.
  - `frontend/.env.example`: Documents `VITE_API_BASE_URL=http://localhost:4000` with explicit security notice that `VITE_` variables are bundled into client JavaScript.
  - `frontend/.gitignore`: Ignores `.env`, `.env.local`, `.env.*.local`, `dist/`, `node_modules/`.
  - `frontend/package.json`: Scripts for `dev`, `build`, `typecheck` (`tsc -b --noEmit`), `preview`, and `test:browser`.
  - `frontend/index.html`: Mobile-responsive viewport meta tag, title "CallSathi — AI Call Assistant".
  - `frontend/tsconfig.json`, `frontend/tsconfig.app.json`, `frontend/tsconfig.node.json`: Strict TypeScript configurations.
  - `frontend/src/vite-env.d.ts`: Vite client environment types.
  - `frontend/src/main.tsx`: React 19 `createRoot` mounting.
  - `frontend/src/index.css`: CSS normalization and global theme variables.
  - `frontend/src/api/health.ts`:
    - Interface definitions for `HealthResponse` (`status: 'ok'`, `service: 'ai-receptionist-backend'`, `uptimeSeconds: number`, `timestamp: string`).
    - Schema validator `isValidHealthPayload(json)`.
    - `checkBackendHealth(signal?: AbortSignal)` with linked internal 5000ms `AbortController` timeout.
    - Categorized error reporting: fetch network errors, timeouts, non-2xx status, and invalid JSON/payload schemas.
  - `frontend/src/App.tsx`:
    - Status pill with accessible role and labels: `Checking` (spinner), `Online` (green indicator), `Unavailable` (amber/red indicator).
    - Request sequencing (`requestSeqRef`) and abort controllers (`activeControllerRef`) preventing race conditions or out-of-order state transitions on unmount or rapid retries.
    - Explicit scope disclaimer: *"Backend online confirms the local HTTP server is reachable on port 4000. It does not establish Gemini Live API availability."*
    - Active persona card: "Everyday Hinglish" with description "Warm, simple Hindi-English conversation" and upcoming notice "Browser voice calling is coming in the next checkpoints."
    - Action button: Disabled "Start conversation" button with caption "Microphone and live voice audio are not yet connected."
    - "Retry" button: Disabled during active check, re-triggers check on demand.
  - `frontend/src/App.css`:
    - Responsive card layout centered on desktop, edge-to-edge padding on mobile.
    - High-contrast text exceeding WCAG AA minimums (dark text on white cards, clean dark background).
    - Visible `:focus-visible` rings for keyboard navigation.
  - `frontend/src/scripts/test-browser-integration.mjs`:
    - Automated integration test driving Headless Chrome via Chrome DevTools Protocol (CDP) using Node.js 22's native `WebSocket`.
    - Spins up backend on port 4000 and static HTTP server on port 5173.
    - Validates 9 criteria: page load, backend health transition to "Online", CORS compliance, disabled action button, mobile viewport (375x812) without horizontal overflow, backend disconnect transition to "Unavailable", backend recovery transition back to "Online", zero console errors, clean process exit.

---

### Checks Run & Actual Results

| Check / Command | Working Directory | PowerShell Exit Code | Result Summary |
| :--- | :--- | :---: | :--- |
| `npm run typecheck` (`tsc -b --noEmit`) | `frontend/` | `0` | 0 TypeScript errors across frontend codebase. |
| `npm run build` (`tsc -b && vite build`) | `frontend/` | `0` | Clean production build in `frontend/dist/` (HTML, JS bundle 191 KB / 59 KB gzip, CSS 3.7 KB). |
| `npm run test:browser` (`test-browser-integration.mjs`) | `frontend/` | `0` | All 9 browser integration checks passed in Headless Chrome: initial load, online transition, CORS origin validation, button state, mobile fit (375x812), offline detection on retry, online recovery on restart, zero console errors. |
| `npm run typecheck` (`tsc --noEmit`) | `backend/` | `0` | 0 TypeScript errors across backend codebase. |
| `npm run build` | `backend/` | `0` | Clean CommonJS production compilation in `backend/dist/`. |
| `npm run test:wav` | `backend/` | `0` | 4/4 synthetic PCM & RIFF/WAVE unit tests passed completely offline. |
| `npm run test:ai` | `backend/` | `0` | 13/13 offline AI lifecycle & failure handling tests passed completely offline. |

---

### Checks Not Run & Why
- **Live AI greeting calls / Gemini Live connections:** Intentionally omitted during V2C1 to conserve API quota. Checkpoint V2C1 focused exclusively on frontend scaffolding, UI layout, and backend HTTP health connectivity.
- **Browser microphone capture & Web Audio Worklet:** Omitted by design; scheduled for Checkpoint V2C2.
- **Acoustic listening verification for regression WAV (`greeting-1793493384839-982c8018.wav`):** Remains pending owner listening.

---

### Git Working-Tree Status
- **Last Commit:** `1098f97` (`feat: complete CallSathi V1 voice engine`)
- **Staged Changes:** None (`git diff --cached` is empty).
- **Modified Tracked Files:** `README.md`, `docs/PLAN.md`, `docs/WORKLOG.md`
- **Untracked Directory:** `frontend/` (contains all V2C1 frontend code, configs, and test scripts).
- **Auto-Commit:** None created for V2C1 (per explicit instruction: "Stop after V2C1 and do not auto-commit V2C1 changes").
- **Secrets & Binaries:** Clean. `backend/.env`, `frontend/.env`, audio files, and reference recordings remain untracked.

---

### Readiness & Next Steps
Checkpoint **V2C1** (Minimal browser interface) is **COMPLETE & VERIFIED**.
Next Checkpoint: **V2C2** (*Browser microphone capture and streaming* via Web Audio API / AudioWorklet).


---

## 2026-11-01 — Task ID: V2C2 (Checkpoint 2.2: Browser Microphone Capture & Live RMS Level Meter)

### Task Instruction (Summary)
1. **User Experience:**
   - Add a clearly labelled "Microphone test" card with:
     - Start microphone button.
     - Stop microphone button (or Cancel request button while requesting).
     - Visible microphone status pill (`idle`, `requesting`, `active`, `stopping`, `error`).
     - Live input-level meter displaying relative level percentage and progress bar.
     - Notice: "Audio stays in this browser during this test. It is not recorded or sent to the server."
   - Keep "Start conversation" disabled because AI calling is not connected.
   - Do not show "AI listening" or "call connected".
2. **Microphone Capture & Metering:**
   - Create a standalone `MicrophoneManager` service and `useMicrophone` React hook to decouple hardware resources from JSX rendering.
   - User-initiated capture only via `navigator.mediaDevices.getUserMedia` with audio preferences (echo cancellation, noise suppression, AGC) and `video: false`.
   - Web Audio API pipeline with `AudioContext`, `MediaStreamAudioSourceNode`, and `AnalyserNode` measuring time-domain RMS input level.
   - Strictly isolate audio: never route microphone audio to `audioContext.destination` (zero audible monitoring or acoustic feedback).
   - Throttle meter updates to ~22 Hz (~45ms) via `requestAnimationFrame` to prevent excessive React renders.
   - Report actual AudioContext sample rate for future conversion pipelines.
3. **Permissions, Error Mapping & Teardown:**
   - Map standard `DOMException` error names (`NotAllowedError`, `NotFoundError`, `NotReadableError`, `OverconstrainedError`, `SecurityError`) into friendly explanations with retry controls.
   - Prevent duplicate concurrent permission requests; track pending requests until settled.
   - Support stopping while permission is pending, invalidating attempt and stopping late-returned streams immediately.
   - Idempotent cleanup stopping all `MediaStreamTrack`s, disconnecting nodes, closing `AudioContext`, and clearing event listeners.
   - Handle unexpected track disconnection (`track.onended`) and navigation (`pagehide`).
4. **Verification & Scope:**
   - Automated Headless Chrome testing using fake media devices (`--use-fake-device-for-media-stream`, `--use-fake-ui-for-media-stream`).
   - Stop after V2C2 without auto-committing.

---

### What Was Implemented & Files Changed
- `frontend/src/services/microphone.ts`:
  - Created `MicrophoneManager` class managing device access, Web Audio nodes, meter loop, and teardown.
  - Implemented `mapMediaError` function categorizing browser exceptions.
  - Audio constraints request preference hints (`echoCancellation: { ideal: true }`, etc.).
  - Secure context validation (`window.isSecureContext` with localhost exception).
  - Attempt sequencing (`attemptSeq`) ensuring late-returning streams after cancellation or unmount are stopped immediately.
  - Partial setup teardown: if `AudioContext` fails after stream acquisition, the stream is released immediately.
  - Listeners for `track.onended` to catch unexpected device disconnection.
- `frontend/src/hooks/useMicrophone.ts`:
  - Created `useMicrophone` hook wrapping `MicrophoneManager` with reactive state (`state`, `inputLevel`, `error`, `actualSampleRate`).
  - Added unmount protection (`isMountedRef`) preventing state updates on unmounted components.
  - Attached `pagehide` listener to trigger clean teardown on page navigation.
- `frontend/src/App.tsx`:
  - Added "Microphone Test" card between Backend Status and Active Persona.
  - Integrated status pill (`Idle`, `Requesting permission`, `Active`, `Stopping`, `Error`).
  - Added privacy guarantee notice: "Audio stays in this browser during this test. It is not recorded or sent to the server."
  - Added accessible progressbar meter (`aria-valuenow`, `aria-valuemin="0"`, `aria-valuemax="100"`) showing relative input percentage and AudioContext sample rate tag.
  - Added action buttons: "Start microphone", "Cancel request" (while pending), "Stop microphone" (while active), and "Retry microphone" (on error).
  - Preserved backend status check and disabled "Start conversation" button.
- `frontend/src/App.css`:
  - Added styling for microphone status pills, privacy notice, meter track & fill gradient, and red danger button.
- `frontend/src/scripts/test-browser-integration.mjs`:
  - Extended CDP test suite to 18 automated checks using Chrome with `--use-fake-device-for-media-stream` and `--use-fake-ui-for-media-stream`.
- `README.md`:
  - Documented V2C2 features, updated project structure, and added "Microphone Testing & Permissions Troubleshooting" guide.
- `docs/PLAN.md`:
  - Marked Checkpoint 2.2 as **`VERIFIED`** (automated test verified; physical test pending owner).
  - Added Architecture Decision 15 (*Browser Microphone Capture, Web Audio Analyser RMS Pipeline & Safe Resource Teardown*).

---

### Checks Run & Actual Results

| Check / Command | Directory | Exit Code | Result Summary |
| :--- | :--- | :---: | :--- |
| `npm run typecheck` (`tsc -b --noEmit`) | `frontend/` | `0` | 0 TypeScript errors across frontend. |
| `npm run build` (`tsc -b && vite build`) | `frontend/` | `0` | Clean production build in `frontend/dist/` (JS 236 KB / 73.5 KB gzip, CSS 8.9 KB). |
| `npm run test:browser` (`test-browser-integration.mjs`) | `frontend/` | `0` | **All 18 automated browser checks passed** in Headless Chrome: initial load, Online transition, disabled conversation button, mobile viewport fit (375x812), initial mic Idle state, Start mic transition to Active, synthetic audio driving meter to 13%, sample rate displayed (48000 Hz), Stop mic resetting meter to 0%, restart mic verification, permission denied error mapping & retry, missing device error mapping, cancel-while-pending stopping late stream, partial setup failure releasing stream, pagehide cleanup, backend offline transition, backend recovery, and zero unexpected console errors. |
| `npm run typecheck` (`tsc --noEmit`) | `backend/` | `0` | 0 TypeScript errors across backend. |
| `npm run build` | `backend/` | `0` | Clean CommonJS production compilation in `backend/dist/`. |
| `npm run test:wav` | `backend/` | `0` | 4/4 synthetic PCM & RIFF/WAVE unit tests passed completely offline. |
| `npm run test:ai` | `backend/` | `0` | 13/13 offline AI failure handling tests passed completely offline. |

---

### Checks Not Run & Why
- **Physical hardware microphone check:** Omitted from automated test run; automated tests used Chrome's `--use-fake-device-for-media-stream` flag. Physical hardware testing remains pending owner verification.
- **Live AI greeting calls / Gemini Live connections:** Omitted to conserve API quota (no backend AI changes in V2C2).
- **AudioWorklet PCM streaming to backend:** Deferred to Checkpoint V2C3.

---

### Git Working-Tree Status
- **Last Commit:** `1098f97` (`feat: complete CallSathi V1 voice engine`)
- **Staged Changes:** None (`git diff --cached` is empty).
- **Modified Tracked Files:** `README.md`, `docs/PLAN.md`, `docs/WORKLOG.md`
- **Untracked Directory:** `frontend/` (contains all V2C1 and V2C2 frontend source, configs, and tests).
- **Auto-Commit:** None created (per explicit instruction: "Do not auto-commit... Stop after this checkpoint").

---

### Readiness Signoff
Checkpoint **V2C2** (Browser microphone capture and live input-level indicator) is **COMPLETE & VERIFIED**.
Automated verification is complete across all 18 criteria.
Owner manual check is ready to run.
Next Checkpoint: **V2C3** (*Backend audio bridge to Gemini Live*).


---

## 2026-11-01 — Task ID: V2C2-DEBUG (Debugging Physical Microphone Capture & 0% Level Failure)

### Observed Owner Failure & Problem Statement
- **Reported Symptom:** The project owner tested physical microphone input on their machine. The UI displayed `Backend Online`, `Microphone Active`, and `AudioContext: 48000 Hz`, but the input level remained **constantly at 0%**. Speaking, retrying, and refreshing did not resolve the issue.
- **Correction of Project Records:** Corrected `docs/PLAN.md` to mark Checkpoint 2.2 as **`IN PROGRESS`** (rather than `VERIFIED`). Synthetic headless browser tests passed previously, but real hardware microphone verification failed on the owner's device.

---

### Pipeline Analysis & Hypotheses Investigated
1. **Audio Graph Clocking (Destination Pull):**
   - In Chromium (especially on Windows with WASAPI), an `AudioContext` rendering thread is driven by the hardware audio destination.
   - An isolated subgraph (`sourceNode -> analyserNode`) with no path connecting to `audioContext.destination` is not pulled by the audio rendering engine on some soundcard backends, causing `analyserNode.getFloatTimeDomainData()` to return constant digital zeros.
2. **AudioContext State vs. Sample Rate:**
   - `audioContext.sampleRate` is determined at construction time and displays `48000 Hz` even if the context is `suspended`. If `audioContext.resume()` did not achieve `running` state, the pipeline would appear initialized while remaining frozen.
3. **Device Selection & System Defaults:**
   - `navigator.mediaDevices.getUserMedia` without explicit `deviceId` requests the system default communication device. On Windows, this can default to an inactive jack, virtual audio cable, or Stereo Mix rather than the owner's physical headset/microphone.
4. **Hardware & Operating System Mute:**
   - If Windows microphone privacy toggles or physical hardware switches mute the input, Chrome sets `track.muted = true`, sending pure digital silence without throwing an error.
5. **Linear Scaling & Rounding vs. Zero Signal:**
   - Quiet conversational speech (RMS < 0.00125) with formula `Math.round(rms * 4.0 * 100)` rounds down to `0%`. Without raw floating-point metrics, it was impossible to distinguish soft audio from true digital silence.

---

### What Was Implemented & Files Changed
- `frontend/src/services/microphone.ts`:
  - **Silent Destination Path:** Added `silentGainNode` (`analyser.connect(silentGain); silentGain.connect(audioContext.destination)` with `silentGain.gain.value = 0.0`). This forces the Web Audio output clock to pull frames through the analyser while outputting absolute digital silence (zero audible sound, zero feedback). Included full cleanup of `silentGainNode`.
  - **Graph Clocking Toggle:** Added `setSilentDestination(enable: boolean)` to allow testing with and without destination pull in real time.
  - **Target Device Selection:** Updated `start(targetDeviceId?: string)` to accept specific devices, and added `getAvailableAudioInputs()` to enumerate microphones without logging device IDs.
  - **Comprehensive Diagnostics Snapshot:** Defined `AudioDiagnostics` interface emitting:
    - `audioContextState`: exact state (`running`, `suspended`, `closed`).
    - `trackLabel`: name of device selected by browser.
    - `trackReadyState`, `trackEnabled`, `trackMuted`.
    - `rawRms`: raw RMS to 6 decimal places (e.g. `0.000000`).
    - `peakAmplitude`: peak sample amplitude to 6 decimal places.
    - `updateCount`: incremented on every `requestAnimationFrame` analysis tick.
    - `lastUpdateTime`: timestamp of latest analysis tick.
    - `observation`: automated evaluation of pipeline state.
- `frontend/src/hooks/useMicrophone.ts`:
  - Exposed `diagnostics`, `availableDevices`, `selectedDeviceId`, `selectDevice()`, and `toggleSilentDestination()`.
  - Fixed StrictMode teardown to avoid invalidating internal manager references across development remounts.
- `frontend/src/App.tsx`:
  - Added temporary developer diagnostics panel inside the Microphone Test card.
  - Added tabular grid showing AudioContext state, track flags, selected device label, raw RMS (6 decimals), peak amplitude, and tick counter.
  - Added device selection dropdown when multiple audio inputs exist.
  - Added toggle button to test connecting/disconnecting silent destination pull.
- `frontend/src/App.css`:
  - Styled diagnostics panel, observation callout, tabular grid, and monospace metrics.
- `frontend/src/scripts/test-browser-integration.mjs`:
  - Updated integration test to verify diagnostics panel elements (`running` state, observation callout, analysis ticks counter).
  - Used Chrome CDP network emulation for offline tests to prevent interference with external processes.

---

### Local Verification Results

| Check / Command | Directory | Exit Code | Result Summary |
| :--- | :--- | :---: | :--- |
| `npm run typecheck` (`tsc -b --noEmit`) | `frontend/` | `0` | Passed (0 TypeScript errors) |
| `npm run build` (`tsc -b && vite build`) | `frontend/` | `0` | Clean production build in `frontend/dist/` |
| `npm run test:browser` (`test-browser-integration.mjs`) | `frontend/` | `0` | **All 18 browser tests passed in real Chrome (v156)**: page load, Online transition, disabled conversation button, mobile fit, offline & recovery via network emulation, mic idle, Start mic transition to Active, synthetic audio driving meter to 39%, sample rate displayed, diagnostics panel verified, Stop resetting meter to 0%, restart verification, permission denied error, missing device error, cancel-while-pending teardown, partial setup teardown, pagehide cleanup, and zero console errors. |
| `npm run typecheck` (`tsc --noEmit`) | `backend/` | `0` | Passed (0 TypeScript errors) |
| `npm run build` | `backend/` | `0` | Clean CommonJS production compilation in `backend/dist/` |
| `npm run test:wav` | `backend/` | `0` | Passed (4/4 synthetic PCM & WAV test sections) |
| `npm run test:ai` | `backend/` | `0` | Passed (13/13 offline AI failure handling tests) |

---

### Verification Limits & Pending Checks
- Automated tests in Headless Chrome pass cleanly with `--use-fake-device-for-media-stream`.
- Real hardware microphone verification remains pending the owner's manual check with the new diagnostics.

---

## 2026-11-01 — Task ID: V2C2-STABILIZE (Fixing Microphone UI Shaking & Layout Stabilization)

### Owner Evidence & Verified Observations
- **Physical Input Detection (Owner-Observed):** The project owner tested the microphone on physical hardware and confirmed that audio detection now functions. The provided screenshot shows ~13% relative input level, nonzero raw RMS, an active AudioContext running at 48000 Hz, and an active Realtek microphone.
- **Observed Defect (UI Shaking):** While capture is active, the frontend visibly shakes / vibrates continuously.
- **Root-Cause Attribution of Original 0% Failure:** The owner provided a secondary screenshot showing 0 samples when the silent destination was disconnected. As required, this observation is recorded separately and is **not claimed as definitive proof** that graph clocking was the original cause, because acoustic speech, proximity, and ambient conditions may have varied between runs. The destination pull path is preserved.
- **Stop / Restart Verification on Physical Hardware:** Remains **pending owner manual testing**.

---

### Root Causes of UI Shaking Identified
1. **Dynamic Observation Callout Height Resizing:**
   - In `frontend/src/services/microphone.ts`, `emitDiagnostics()` was invoked on every animation frame (~45ms / ~22 Hz).
   - Across audio boundaries, `observation` toggled rapidly between 1 line ("Microphone signal detected..."), 2 lines ("Low input detected..."), and 3 lines ("No input detected: Analyser is returning...").
   - This resized `.diag-observation-callout` between 60.8px and 73.4px (a 12.625px delta) 22 times per second, vertically shifting every element below it (the diagnostics grid, action buttons, persona card, and footer).
2. **Windows 17px Vertical Scrollbar Flickering:**
   - The height oscillation around the viewport boundary caused the Windows vertical scrollbar (17px width) to repeatedly appear and disappear.
   - Because `.app-layout` is centered (`margin: 0 auto`), the appearance and disappearance of the scrollbar caused the entire page to violently jerk horizontally by ~8.5px at 22 Hz.
3. **Unreserved Numeric Widths & Non-Tabular Digits:**
   - `.meter-value` lacked a fixed min-width (`min-width: 3.5rem`), causing inline expansion when crossing single-to-double digit boundaries (e.g. `0%` -> `9%` -> `13%`).
4. **CSS `transition: all` on Action Buttons:**
   - `.btn` had `transition: all 0.15s ease-in-out;`. Container shifts inadvertently triggered layout transition animations on the Stop and Start buttons.
5. **Full React Component Re-renders on Every Frame:**
   - Updating `diagnostics` state at 22 Hz forced React to re-render the entire `App` component and all child DOM nodes on every animation frame.

---

### What Was Implemented & Files Changed

1. **Dual-Rate Measurement & Emission Loop (`frontend/src/services/microphone.ts`):**
   - Decoupled visual level metering from developer diagnostics updates:
     - **Fast Loop (~22 Hz / ~45ms):** Reads `AnalyserNode` time-domain buffer and calls `this.callbacks.onLevelChange(relativeLevel)` so the visual meter fill animates smoothly.
     - **Throttled Diagnostics Loop (~3 Hz / ~333ms):** Computes RMS, peak amplitude, tick counter, strictly zero-padded timestamp (`HH:MM:SS.mmm`), and calls `this.emitDiagnostics()`.
   - Concise observation strings: Formatted pipeline observation messages with consistent length to fit within the reserved container.
2. **CSS Layout Stabilization (`frontend/src/index.css`, `frontend/src/App.css`):**
   - **`scrollbar-gutter: stable`:** Added to `html` in `frontend/src/index.css` to reserve scrollbar space permanently, completely eliminating horizontal jump shifts.
   - **Button Transitions:** Replaced `transition: all` on `.btn` with explicit visual properties: `transition: background-color 0.15s ease-in-out, border-color 0.15s ease-in-out, color 0.15s ease-in-out, opacity 0.15s ease-in-out;`.
   - **Meter Stability:**
     - `.meter-wrapper`: Added `contain: layout;`.
     - `.meter-value`: Added `min-width: 3.5rem; text-align: right; font-variant-numeric: tabular-nums; display: inline-block; flex-shrink: 0;`.
     - `.meter-track`: Added `contain: paint; position: relative; overflow: hidden; box-sizing: border-box;`.
     - `.meter-fill`: Positioned absolutely (`position: absolute; top: 0; left: 0; bottom: 0; contain: paint; will-change: width;`), animating smoothly strictly within the track.
   - **Diagnostics Panel Stability:**
     - `.diagnostics-panel`: Added `contain: layout;`.
     - `.diag-observation-callout`: Set `min-height: 5rem; box-sizing: border-box; display: flex; align-items: flex-start;` reserving space for up to 3 lines so message changes never shift the layout.
     - `.diag-grid`: Configured equal 2-column layout (`grid-template-columns: repeat(2, minmax(0, 1fr));`) with mobile breakpoint (`1fr`), preventing wide strings from stretching grid columns.
     - `.diag-item`: Fixed `min-height: 3.25rem; box-sizing: border-box; overflow: hidden;`.
     - `.diag-val`: Enforced `white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-variant-numeric: tabular-nums;`.
3. **React Component Memoization & Default Collapsed Diagnostics (`frontend/src/App.tsx`):**
   - Removed `open` attribute from `<details className="diagnostics-panel">` so developer tracing defaults to collapsed.
   - Extracted and memoized `InputMeter` (`React.memo`) and `DiagnosticsSection` (`React.memo`), isolating high-frequency level updates from diagnostics DOM nodes.
4. **Automated Headless Chrome Layout Stability Test (`frontend/src/scripts/test-browser-integration.mjs`):**
   - Implemented CDP bounding client rect measurement helper (`measureLayoutStability`).
   - Recorded `top`, `left`, `width`, and `height` across 10 consecutive frames (~600ms) with active synthetic audio.
   - Verified that `.app-layout`, `.status-card`, `.mic-card`, `.persona-card`, `.meter-wrapper`, `.meter-track`, `.diag-observation-callout`, and `.diag-grid` deviate by **less than 0.5px**.
   - Verified layout stability in both collapsed and expanded states, as well as mobile viewport (375x812).

---

### Local Verification Results

| Check / Command | Directory | Exit Code | Result Summary |
| :--- | :--- | :---: | :--- |
| `npm run typecheck` (`tsc -b --noEmit`) | `frontend/` | `0` | Passed (0 TypeScript errors) |
| `npm run build` (`tsc -b && vite build`) | `frontend/` | `0` | Clean production build in `frontend/dist/` (JS 244 KB / 75.6 KB gzip, CSS 11.6 KB) |
| `npm run test:browser` (`test-browser-integration.mjs`) | `frontend/` | `0` | **All layout stability & functional checks passed**: verified collapsed by default, verified < 0.5px layout stability while collapsed, verified expanded state elements, verified < 0.5px layout stability while expanded, verified mobile viewport fit, clean Stop teardown, clean restart, permission error mapping, missing device error, cancellation, partial setup cleanup, pagehide teardown, and zero console errors. |
| `npm run typecheck` (`tsc --noEmit`) | `backend/` | `0` | Passed (0 TypeScript errors) |
| `npm run build` | `backend/` | `0` | Clean CommonJS production compilation in `backend/dist/` |
| `npm run test:wav` | `backend/` | `0` | Passed (4/4 synthetic PCM & WAV test sections) |
| `npm run test:ai` | `backend/` | `0` | Passed (13/13 offline AI failure handling tests) |

---

### Verification Limits & Pending Checks
- **Physical Input Detection:** Confirmed owner-observed (~13% input level, nonzero RMS, Realtek mic).
- **Physical Hardware Stop / Restart:** Confirmed verified by owner on physical hardware. Checkpoint V2C2 verified.
- **Silent Destination Clocking Attribution:** Remained unproven and kept separate.
- **Git Status:** Uncommitted working tree preserved (no auto-commit). Everyday Hinglish preserved as active persona; Hindi Classic preserved as backup.

---

## 2026-11-01 — Task ID: V2C3 (Browser-to-Backend WebSocket Connection Test)

### Owner Verification & Checkpoint 2.2 Signoff
- **Owner Feedback:** The project owner confirmed that the microphone UI now works correctly following the layout stabilization fix.
- **Checkpoint 2.2 Status:** Updated in `docs/PLAN.md` to **`VERIFIED`** with owner-confirmed microphone operation, layout stability (zero shaking), and Stop/restart behavior on physical hardware.
- **Preservation:** Preserved working microphone capture, diagnostics panel, both assistant persona presets (`Everyday Hinglish` active, `Hindi Classic` backup), and all backend AI functionality.

---

### Task Instruction & Scope
Implement CallSathi V2C3: a browser-to-backend WebSocket connection test. Add a separate "Connection test" card where the owner can connect the browser to the backend, exchange a small validated test message, and disconnect safely. No microphone audio transmission or Gemini Live session bridging yet (control messages and latency measurement only).

---

### What Was Implemented & Files Changed

1. **Backend Dependencies (`backend/package.json`):**
   - Added `ws` (v8.22.1) and `@types/ws` (v8.18.2).
   - Added npm test script `"test:session": "tsx src/scripts/test-session-gateway.ts"`.

2. **Backend WebSocket Gateway Service (`backend/src/services/session/session-gateway.ts`):**
   - **Endpoint & Routing:** Attaches to the existing HTTP server instance on `/ws/session` via explicit `server.on('upgrade')` routing (`noServer: true`). Does not start an additional backend port.
   - **Strict Origin Enforcement:** Checks incoming `req.headers.origin` strictly against `FRONTEND_ORIGIN` (`http://localhost:5173`). Rejects missing or mismatched Origin headers with HTTP 403 Forbidden.
   - **Environment Boundary:** Enabled exclusively in development mode (`NODE_ENV === 'development'`). Rejecting upgrade with HTTP 404 in non-development mode prevents exposure prior to user authentication.
   - **Strict Payload & Type Security:** Configured `maxPayload: 8192` (8 KiB limit) and disabled compression (`perMessageDeflate: false`). Rejects binary messages with WebSocket close code 1003 (`Unsupported Data`). Rejects oversized payloads with close code 1009 (`Message Too Big`).
   - **Versioned JSON Protocol (v1):**
     - Handshake: Immediately upon connection, backend assigns a UUID `sessionId` and sends `{"type": "session.ready", "protocolVersion": 1, "sessionId": "<UUID>"}`.
     - Ping / Pong: Accepts `{"type": "session.ping", "requestId": "<string>"}` (validating `requestId` is 1 to 64 characters) and replies with `{"type": "session.pong", "requestId": "<matching string>"}`.
     - Malformed JSON closes with code 1002; unsupported message types close with code 1008.
   - **Sliding-Window Rate Limiting:** Enforces a limit of 30 messages within 10 seconds per connection; exceeding connections are closed with code 1008 (`Rate limit exceeded`).
   - **Heartbeat & Graceful Shutdown:** Tracks dead connections via WebSocket ping/pong frames (`heartbeatIntervalMs: 30000`). During server shutdown, notifies connected clients with close code 1001 (`Server shutting down`), allows a bounded 1.5s grace period, and forcefully terminates lingering sockets before server exit.

3. **Backend Server Integration (`backend/src/server.ts`):**
   - Attached `sessionGateway` to the existing HTTP `server` instance.
   - Updated `gracefulShutdown` to await `sessionGateway.close(1500)` before closing the HTTP listener, staying well within the overall 10s shutdown deadline.

4. **Backend Automated Offline Test Suite (`backend/src/scripts/test-session-gateway.ts`):**
   - Implemented a 12-scenario test suite running against an ephemeral HTTP server on `127.0.0.1:0`:
     1. Valid connection and `session.ready` handshake.
     2. Application `session.ping` and `session.pong` matching.
     3. Missing Origin rejection (HTTP 403).
     4. Disallowed/mismatched Origin rejection (HTTP 403).
     5. Invalid path rejection (HTTP 404).
     6. Disabled endpoint in production mode (HTTP 404).
     7. Malformed JSON rejection (code 1002).
     8. Unsupported message type & invalid requestId length rejection (code 1008).
     9. Binary message rejection (code 1003).
     10. Oversized payload (> 8 KiB) rejection (code 1009).
     11. Message-rate limit rejection (code 1008).
     12. Bounded graceful shutdown with close code 1001.

5. **Frontend Connection Service (`frontend/src/services/session-socket.ts`):**
   - Implemented `SessionSocketManager` using browser's native `WebSocket`.
   - Derived URL via URL parsing: `http://` -> `ws://`, `https://` -> `wss://`, path `/ws/session`. Zero credentials or API keys in URL.
   - Enforced 5-second connection & readiness timeout covering both socket open and `session.ready` validation.
   - Enforced attempt sequencing tokens (`attemptSeq`) ensuring cancelled or superseded attempts cannot trigger late connections.
   - Implemented `sendPing()` measuring high-precision round-trip time (`performance.now()`) with a 3-second timeout and single in-flight ping constraint.
   - Implemented bounded `disconnect()` with fallback settle timer.

6. **Frontend Hook (`frontend/src/hooks/useSessionSocket.ts`):**
   - Exposed `state`, `sessionId`, `error`, `roundTripTimeMs`, `isPingPending`, `connect()`, `disconnect()`, `sendPing()`.
   - Handled React 19 StrictMode remounts and `pagehide` teardown.

7. **Frontend User Interface (`frontend/src/App.tsx` & `App.css`):**
   - Added separate **Connection Test** card with:
     - Status pill (`Disconnected`, `Connecting`, `Connected`, `Disconnecting`, `Error`).
     - Scope notice: *"This checks the browser–backend connection only. No audio is sent."*
     - Metadata grid showing session UUID and protocol version when connected.
     - Round-trip time display with tabular numerals (`font-variant-numeric: tabular-nums`).
     - Disclaimer: *"Transport round-trip latency measured via application ping/pong (not AI voice synthesis latency or telephony PSTN latency)."*
     - Contextual action buttons: `Connect to backend`, `Cancel connection`, `Send test ping`, `Disconnect`.
   - Maintained complete independence between connection test and microphone test. Connecting WebSocket does not activate microphone; starting microphone does not open WebSocket.

8. **Headless Chrome CDP Browser Integration Tests (`frontend/src/scripts/test-browser-integration.mjs`):**
   - Extended automated test script to verify:
     - Initial Disconnected state with `—` RTT and explanatory notice.
     - Connect transition -> `session.ready` receipt -> Connected state.
     - Valid session ID display (UUID length >= 32).
     - `Send test ping` execution and round-trip time measurement.
     - Clean Disconnect and Reconnect cycle.
     - Cancellation while connecting.
     - Zero activation of microphone during socket operations.
     - Layout stability (< 0.5px deviation) across all cards during socket operations.

---

### Local Verification Results

| Check / Command | Directory | Exit Code | Result Summary |
| :--- | :--- | :---: | :--- |
| `npm run typecheck` (`tsc --noEmit`) | `backend/` | `0` | Passed (0 TypeScript errors) |
| `npm run build` (`tsc`) | `backend/` | `0` | Clean CommonJS compilation in `backend/dist/` |
| `npm run test:wav` | `backend/` | `0` | Passed (4/4 synthetic PCM & WAV test sections) |
| `npm run test:ai` | `backend/` | `0` | Passed (13/13 offline AI failure handling tests) |
| `npm run test:session` | `backend/` | `0` | **All 12 backend WebSocket gateway tests passed offline**: valid connection, `session.ready` handshake, ping/pong matching, missing Origin rejection (403), untrusted Origin rejection (403), invalid path (404), production disabled mode (404), malformed JSON (1002), unsupported type/invalid requestId (1008), binary rejection (1003), oversized payload (1009), rate limit (1008), and graceful shutdown (1001). |
| `npm run typecheck` (`tsc -b --noEmit`) | `frontend/` | `0` | Passed (0 TypeScript errors) |
| `npm run build` (`tsc -b && vite build`) | `frontend/` | `0` | Clean production build in `frontend/dist/` (JS 253.8 KB / 77.5 KB gzip, CSS 13.4 KB) |
| `npm run test:browser` (`test-browser-integration.mjs`) | `frontend/` | `0` | **All browser integration tests passed in Headless Chrome**: page load & Online recovery, disabled conversation button, mobile viewport fit (375x812), initial socket Disconnected state, Connect -> `session.ready` handshake -> Connected state, session UUID displayed, application ping RTT measured (5.0 ms), clean disconnect and reconnect, cancel while connecting, mic independence verification, mic idle state, Start mic transition to Active with synthetic audio, sample rate displayed, collapsed & expanded diagnostics layout stability (< 0.5px deviation), clean mic Stop & restart, error mapping, and zero console errors. |

---

### Verification Limits & Pending Checks
- **Automated Verification:** 100% complete across both offline backend test suite and browser CDP test suite.
- **Owner Manual Retest:** Pending manual check of the Connection Test card by the project owner.
- **Git Status:** Uncommitted working tree preserved (no auto-commit). No V2C4 features implemented. Active persona `Everyday Hinglish` and backup `Hindi Classic` preserved unchanged.

---

### Manual Verification Instructions for Project Owner
1. Ensure both backend and frontend are running:
   - Backend: `cd backend && npm run dev` (starts on port 4000)
   - Frontend: `cd frontend && npm run dev` (starts on port 5173)
2. Open `http://localhost:5173` in your browser.
3. In the **Connection Test** card, verify the status pill shows `Disconnected` and RTT shows `—`.
4. Click **Connect to backend**:
   - Status pill moves to `Connecting`, then settles to `Connected`.
   - Your assigned server `Session ID` (UUID) appears.
5. Click **Send test ping**:
   - The button shows `Measuring...` momentarily.
   - The **Browser–backend round-trip time** updates with your live round-trip latency (e.g. `4.8 ms`).
6. Click **Disconnect**:
   - Status returns cleanly to `Disconnected`.
7. Click **Connect to backend** once more to confirm clean reconnection.

---

## 2026-11-01 - CallSathi V2C4A: Local AudioWorklet Raw Sample Capture

### Task Objectives
1. Implement CallSathi Checkpoint 2.4A: local browser `AudioWorklet` capture of raw microphone Float32 audio samples at the `AudioContext`'s native sample rate.
2. Pre-allocate a bounded pool of 8 `Float32Array(2048)` buffers (64 KiB total memory, ~341ms headroom at 48kHz) inside `AudioCaptureProcessor` (`public/worklets/audio-capture-processor.js`).
3. Ensure real-time audio thread safety: zero console logging, zero promises, zero blocking calls, and zero repeated allocations inside `process()`.
4. Transfer completed 2048-sample blocks via `MessagePort.postMessage` with `ArrayBuffer` transfer semantics (`[buffer]`).
5. Zero-allocation recycling: main thread immediately returns recycled `ArrayBuffer`s to the worklet pool upon receipt.
6. Enforce explicit memory bounding: trigger an explicit `overrun` error event and cleanly halt if the buffer pool is exhausted due to main-thread processing delays (backpressure).
7. Connect Web Audio graph with a silent destination path (`source -> worklet -> silentGain(0.0) -> destination`) to maintain hardware frame clocking on desktop platforms without speaker feedback.
8. Enforce strict mutual exclusion between the Standalone Microphone Test (`useMicrophone`) and Raw Audio Capture Test (`useRawAudioCapture`): starting one disables the other and displays an informative notice.
9. Verify all components through both synthetic unit tests (`npm run test:worklet`) and Headless Chrome CDP browser integration tests (`npm run test:browser`), including layout stability (< 0.5px deviation).
10. Preserve working backend AI engine, WebSocket session gateway, and approved personas (`Everyday Hinglish` active, `Hindi Classic` backup).

---

### Files Created & Modified

#### Created
- `frontend/public/worklets/audio-capture-processor.js`: Dedicated AudioWorklet processor module. Batches Float32 samples across arbitrary quantum sizes into 2048-frame mono blocks, manages the 8-buffer pre-allocated pool, transfers ArrayBuffers, recycles returned buffers, and halts on pool exhaustion with an `overrun` message.
- `frontend/src/services/raw-audio-worklet.ts`: Main-thread controller (`RawAudioWorkletManager`) managing `getUserMedia`, `AudioContext`, worklet module loading via `audioWorklet.addModule()`, silent gain node clocking, RMS/peak metrics, UI throttling (~4-5 Hz), and idempotent teardown.
- `frontend/src/hooks/useRawAudioCapture.ts`: React hook exposing capture state, statistics, error details, start/stop methods, and handling unmount / `pagehide` teardown.
- `frontend/src/scripts/test-worklet-synthetic.mjs`: Synthetic unit test suite verifying pool sizing, 128-quantum batching, block structure, stereo-to-mono averaging, variable quanta, buffer recycling, overrun detection, and stop signal.

#### Modified
- `frontend/package.json`: Added `"test:worklet": "node src/scripts/test-worklet-synthetic.mjs"`.
- `frontend/src/App.tsx`: Added "Raw Audio Capture Test" card with live statistics grid (Sample rate, Mono channel, Block count, Sample frames, Duration, Raw RMS, Peak amplitude, Last block time), observation callout, status pill, and mutual exclusion with standalone microphone test.
- `frontend/src/App.css`: Added status pill styles (`.raw-status-*`), exclusion warning banner (`.exclusion-notice`), and confirmed tabular numeral layout containment.
- `frontend/src/scripts/test-browser-integration.mjs`: Extended CDP browser test suite with 5 dedicated Raw Audio Capture test phases: initial state verification, mutual exclusion (mic active blocks raw), AudioWorklet active block capture & RMS/peak verification, mutual exclusion (raw active blocks mic), layout stability (< 0.5px deviation), clean stop, and restart.
- `docs/PLAN.md`: Updated Checkpoint 2.4 status and added Architecture Decision 18.
- `docs/WORKLOG.md`: Added V2C4A implementation and verification log.
- `README.md`: Documented V2C4A local AudioWorklet capture capabilities and updated planned roadmap.

---

### Verification Results

| Check / Command | Directory | Exit Code | Result Summary |
| :--- | :--- | :---: | :--- |
| `npm run test:worklet` | `frontend/` | `0` | **Passed 7/7 synthetic tests**: pool pre-allocation (8x2048 Float32), 128-frame mono quanta batching to 2048, transfer semantics, stereo-to-mono averaging ((0.6+0.2)/2=0.4), variable render quanta (64/256/1728), zero-allocation buffer recycling, overrun detection under backpressure, and stop signal handling. |
| `npm run typecheck` (`tsc -b --noEmit`) | `frontend/` | `0` | Passed (0 TypeScript errors) |
| `npm run build` (`tsc -b && vite build`) | `frontend/` | `0` | Clean production build; worklet copied to `frontend/dist/worklets/audio-capture-processor.js`. |
| `npm run test:browser` (`test-browser-integration.mjs`) | `frontend/` | `0` | **Passed all CDP tests in Headless Chrome**: Backend Online, WebSocket Connect & Ping (8 ms), Mic active (14%), Collapsed & expanded mic layout stability (< 0.5px deviation), Raw Audio Capture initial UI state, Mutual exclusion (Mic blocks Raw), AudioWorklet sample acquisition (16 blocks, 32,768 frames, RMS: 0.001724, Peak: 0.003365), Mutual exclusion (Raw blocks Mic), Raw layout stability (< 0.5px deviation), Raw Stop & clean restart, Permission denied error mapping, Not found error, Pending cancellation, Partial setup cleanup, Pagehide teardown, and 0 unexpected console errors. |
| `npm run typecheck` (`tsc --noEmit`) | `backend/` | `0` | Passed (0 TypeScript errors) |
| `npm run test:wav` | `backend/` | `0` | Passed (4/4 synthetic PCM & WAV test sections) |
| `npm run test:ai` | `backend/` | `0` | Passed (13/13 offline AI failure handling tests) |
| `npm run test:session` | `backend/` | `0` | Passed (all 12 WebSocket session gateway tests) |

---

### Verification Limits & Pending Checks
- **Automated Verification:** 100% complete across synthetic worklet unit tests, browser CDP integration tests, and backend offline test suites.
- **Owner Manual Testing Status:**
  - V2C3 (WebSocket Connection Test card): Pending owner manual verification.
  - V2C4A (Raw Audio Capture Test card): Pending owner manual verification.
- **Git Status:** Uncommitted working tree preserved (no auto-commit). No V2C4B/C/D features implemented. Active persona `Everyday Hinglish` and backup `Hindi Classic` preserved unchanged.

---

### Manual Verification Instructions for Project Owner
1. Ensure both backend and frontend are running:
   - Backend: `cd backend && npm run dev` (starts on port 4000)
   - Frontend: `cd frontend && npm run dev` (starts on port 5173)
2. Open `http://localhost:5173` in your browser.
3. Locate the new **Raw Audio Capture Test** card below the Microphone Test card:
   - Status pill shows `Idle`.
   - Blocks captured shows `0`, Sample frames shows `0`, Duration shows `0.00 s`, RMS shows `0.000000`, Peak shows `0.000000`.
   - Button shows `Start raw capture`.
4. Test Mutual Exclusion:
   - Scroll up to **Microphone Test** and click **Start microphone**.
   - Observe that in **Raw Audio Capture Test**, the button is disabled and an amber notice appears: *"Microphone test is currently active. Stop it before starting raw capture."*
   - Click **Stop microphone** in the Microphone Test card.
   - Observe that the amber notice disappears and **Start raw capture** re-enables.
5. Test Raw Audio Capture:
   - Click **Start raw capture**:
   - Status pill transitions to `Active (capturing)`.
   - Observe the live statistics updating smoothly (~4-5 Hz):
     - **Blocks captured** counts up (e.g. 23, 47, ...).
     - **Sample frames** increments by 2048 per block (e.g. 47,104, 96,256, ...).
     - **Duration** increments cleanly (e.g. 1.00 s, 2.00 s, ...).
     - **Raw RMS** and **Peak amplitude** reflect your microphone's live sound (or room noise).
   - Observe that in the **Microphone Test** card above, **Start microphone** is disabled with notice: *"Raw audio capture is currently active. Stop it before starting the microphone test."*
   - Verify layout is rock solid with zero shaking or jitter.
6. Test Stop and Restart:
   - Click **Stop raw capture**:
   - Status pill returns to `Idle`.
   - In the Microphone Test card, **Start microphone** re-enables.
   - Click **Start raw capture** once more to verify clean restart, then stop it.

---

## 2026-11-01 - CallSathi V2C4B: Streaming PCM Audio Conversion & Sample-Rate Resampling

### Task Objectives
1. Implement CallSathi Checkpoint 2.4B: convert locally captured Float32 audio into a validated, mono, signed 16-bit little-endian PCM stream suitable for the Gemini Live audio input bridge.
2. Confirm official target format from current Google Gemini Live API documentation: `16000 Hz, mono (1 channel), signed 16-bit little-endian linear PCM` (`MIME: audio/pcm;rate=16000`). Contrast with model output speech at `24000 Hz`.
3. Support actual browser `AudioContext` hardware rates (`48000 Hz`, `44100 Hz`, `96000 Hz`, and `16000 Hz` pass-through). Explicitly validate and reject unsupported sample rates (e.g. 22050 Hz, 8000 Hz, <= 0).
4. Implement a streaming anti-alias resampler using a linear-phase Blackman-windowed sinc polyphase FIR filter.
5. Apply exact rational phase tracking ($\text{step} / \text{den} = F_{in} / \gcd(F_{in}, 16000)$) to eliminate cumulative sample-count rounding errors and timing drift.
6. Quantize finite samples to $[-32768, 32767]$ with symmetric rounding (`-1.0 -> -32768`, `+1.0 -> 32767`, `0.0 -> 0`), and pack bytes explicitly in little-endian order.
7. Reject non-finite input samples (`NaN`, `+/-Infinity`) with controlled error aborts.
8. Emit fixed 20 ms PCM chunks (320 samples / 640 bytes per chunk). On `finish()`, flush causal filter delay with zeros, emit remaining full chunks, and emit any final partial chunk as a frame-aligned slice ($2k$ bytes, $1 \le k < 320$).
9. Maintain bounded memory ($< 32\text{ KiB}$ total): filter history $< 200$ samples, pending buffer $< 320$ samples, precomputed tables $< 16\text{ KiB}$. Independent chunk ownership; worklet input buffers recycled unconditionally in `try ... finally`.
10. Add local "PCM Audio Conversion Test" UI mode with three-way mutual exclusion against Standalone Microphone and Raw Audio Capture tests.
11. Build a 12-test offline synthetic suite (`npm run test:pcm`) and extend the Headless Chrome CDP browser suite (`npm run test:browser`).
12. Preserve approved assistant personas (`Everyday Hinglish` active, `Hindi Classic` backup) and working backend AI engine.

---

### Files Created & Modified

#### Created
- `frontend/src/services/pcm-converter.ts`: Core streaming resampler and signed 16-bit PCM encoder (`PcmAudioConverterImpl` and `createPcmConverter`). Implements Blackman-windowed sinc polyphase FIR filtering, exact integer rational phase progression, little-endian byte serialization, non-finite sample rejection, 20 ms (640-byte) chunking, and tail flushing on `finish()`.
- `frontend/src/services/pcm-conversion.ts`: Main-thread manager (`PcmConversionManager`) coordinating AudioWorklet capture, passing Float32 blocks to the converter, counting/discarding emitted chunks, throttling UI updates (~4–5 Hz), and handling idempotent resource teardown.
- `frontend/src/hooks/usePcmConversion.ts`: React hook exposing conversion state, statistics, error details, start/stop methods, and handling unmount / `pagehide` teardown.
- `frontend/src/scripts/test-pcm-converter.mjs`: 12-test synthetic unit test suite validating quantization, little-endian byte order, clipping, non-finite rejection, same-rate behavior, multi-rate conversion (44.1k, 48k, 96k), block-boundary independence (0 byte diff), 0.00% long-run drift, passband 1 kHz preservation (< 0.2 dB), and anti-alias suppression (> 75 dB).

#### Modified
- `frontend/package.json`: Added `"test:pcm": "node src/scripts/test-pcm-converter.mjs"`.
- `frontend/src/App.tsx`: Added "PCM Audio Conversion Test" card with live metrics grid (Source sample rate, Target format, Input frames, PCM output frames, Chunks produced, Bytes produced, Output duration, Last chunk time), observation callout, status pill, and three-way mutual exclusion notices and button disabled states across Mic, Raw Capture, and PCM Conversion cards.
- `frontend/src/App.css`: Added status pill styles (`.pcm-status-*`) and confirmed layout containment.
- `frontend/src/scripts/test-browser-integration.mjs`: Extended CDP browser test suite with PCM Conversion initial state verification, mutual exclusion (Mic blocks PCM, PCM blocks Mic and Raw), chunk production verification (>= 2 chunks, >= 640 frames, >= 1280 bytes), layout stability (< 0.5px deviation), clean stop, and restart.
- `docs/PLAN.md`: Updated Checkpoint 2.4B status to `IMPLEMENTED` and added Architecture Decision 19.
- `docs/WORKLOG.md`: Added V2C4B implementation and verification log.
- `README.md`: Documented V2C4B capabilities, official target format citation, filter specifications, and updated planned roadmap.

---

### Verification Results

| Check / Command | Directory | Exit Code | Result Summary |
| :--- | :--- | :---: | :--- |
| `npm run test:pcm` | `frontend/` | `0` | **Passed 12/12 synthetic tests:** Silence produced zeroed bytes (0x0000); exact PCM quantization values (-1.0 -> -32768, 1.0 -> 32767) and little-endian byte order verified; full-scale clipping verified; non-finite sample rejection verified; same-rate 16 kHz pass-through verified; 48k, 96k, and 44.1k output counts verified; block-boundary independence verified (100% bit-for-bit identical, 0 byte differences); long-run drift verified (80000/80000 frames @ 44.1k, 0.00% drift); dispose guards verified; passband 1 kHz tone preserved (< 0.2 dB variation, measured 0.00 dB); anti-alias filter suppressed out-of-band 11 kHz tone by -77.1 dB (> 40 dB required); unsupported rate rejection verified. |
| `npm run test:worklet` | `frontend/` | `0` | Passed 7/7 AudioWorklet processor unit tests. |
| `npm run typecheck` (`tsc -b --noEmit`) | `frontend/` | `0` | Passed (0 TypeScript errors). |
| `npm run build` (`tsc -b && vite build`) | `frontend/` | `0` | Clean production build in `frontend/dist/`. |
| `npm run test:browser` (`test-browser-integration.mjs`) | `frontend/` | `0` | **Passed all CDP tests in Headless Chrome:** Backend Online, WebSocket Connect & Ping (16.7 ms), Standalone Mic active (26%), Collapsed & expanded mic layout stability (< 0.5px), Raw Audio Capture sample acquisition (11 blocks, 22,528 frames), Raw layout stability (< 0.5px), PCM Conversion initial UI state, Mutual exclusion (Mic blocks PCM), PCM conversion active chunk production (2 chunks, 640 frames, 1280 bytes), Mutual exclusion (PCM blocks Mic and Raw), PCM layout stability (< 0.5px), PCM Stop & clean restart, Permission denied error mapping, Not found error, Pending cancellation, Partial setup cleanup, Pagehide teardown, and 0 unexpected console errors. |
| `npm run typecheck` (`tsc --noEmit`) | `backend/` | `0` | Clean TypeScript compilation (0 errors). |
| `npm run test:wav` | `backend/` | `0` | Passed 4/4 synthetic PCM & WAV test sections. |
| `npm run test:ai` | `backend/` | `0` | Passed 13/13 offline AI failure handling tests. |
| `npm run test:session` | `backend/` | `0` | Passed all 12 WebSocket session gateway tests. |

---

### Verification Limits & Pending Checks
- **Automated Verification:** 100% complete across offline converter test suite, synthetic worklet test suite, browser CDP integration test suite, and backend test suites.
- **Owner Manual Testing Status:**
  - V2C3 (WebSocket Connection Test card): Pending owner manual verification.
  - V2C4A (Raw Audio Capture Test card): Pending owner manual verification.
  - V2C4B (PCM Audio Conversion Test card): Pending owner manual verification.
- **Git Status:** Uncommitted working tree preserved (no auto-commit). No V2C4C/D or V2C5 features implemented. Active persona `Everyday Hinglish` and backup `Hindi Classic` preserved unchanged.

---

### Manual Verification Instructions for Project Owner
1. Ensure both backend and frontend are running:
   - Backend: `cd backend && npm run dev` (starts on port 4000)
   - Frontend: `cd frontend && npm run dev` (starts on port 5173)
2. Open `http://localhost:5173` in your browser.
3. Locate the new **PCM Audio Conversion Test** card below the Raw Audio Capture Test card:
   - Status pill shows `Idle`.
   - Input frames shows `0`, Output frames shows `0`, Chunks produced shows `0 (20 ms each)`, Bytes produced shows `0 B`, Duration shows `0.00 s`.
   - Target format shows `16000 Hz, 16-bit mono PCM (LE)`.
   - Button shows `Start PCM conversion`.
4. **Test Three-Way Mutual Exclusion:**
   - In **Microphone Test**, click **Start microphone**.
   - Observe that in both **Raw Audio Capture Test** and **PCM Audio Conversion Test**, Start buttons are disabled with notice: *"Microphone test is currently active. Stop it before starting..."*
   - Stop the microphone test.
   - Click **Start raw capture** in the Raw Audio Capture card.
   - Observe that in **PCM Audio Conversion Test**, **Start PCM conversion** is disabled with notice: *"Raw audio capture is currently active. Stop it before starting PCM conversion."*
   - Stop the raw capture test.
   - Observe that all Start buttons re-enable.
5. **Test PCM Audio Conversion:**
   - Click **Start PCM conversion**:
   - Status pill transitions to `Active (converting)`.
   - Observe the live metrics updating smoothly (~4–5 Hz):
     - **Input frames** increments (e.g. `49,152`, `98,304`, ...).
     - **PCM output frames** increments at target rate (e.g. `16,384`, `32,768`, ...).
     - **Chunks produced** counts up (e.g. `51 (20 ms each)`, `102 (20 ms each)`, ...).
     - **Bytes produced** increments by 640 B per chunk (e.g. `32,640 B`, `65,280 B`, ...).
     - **Output duration** increments in seconds (`1.02 s`, `2.05 s`, ...).
   - In both **Microphone Test** and **Raw Audio Capture Test** cards above, Start buttons are disabled with notice: *"PCM audio conversion is currently active. Stop it before starting..."*
   - Verify layout is rock solid with zero shaking or jitter.
6. **Test Stop and Restart:**
   - Click **Stop PCM conversion**:
   - Status pill returns cleanly to `Idle`.
   - Buttons in Microphone and Raw Capture cards re-enable.
   - Click **Start PCM conversion** once more to verify clean restart, then stop it.

---

## 2026-11-09 - CallSathi V2C4B: Resampler Hardening, Resource Ownership & Lifecycle Correctness

### Objectives
1. Independently verify and correct all technical defects identified in the V2C4B technical audit prior to starting V2C4C.
2. Fix 44.1 kHz polyphase phase-wrap boundary defect: eliminate 10% center-tap interpolation error when wrapping from phase 63.
3. Fix `PcmConversionManager` resource ownership: eliminate orphaned microphone tracks during async cancellation, prevent cross-attempt teardown races, and ensure `isPendingPermission` cannot be cleared by stale attempts.
4. Enforce converter lifecycle contracts: make `finish()` strictly idempotent, reject `push()` after `finish()`, and handle zero-length inputs safely.
5. Correct normal Stop versus error abort behavior: normal Stop preserves final session statistics in the UI while flushing final tail; error aborts (`OVERRUN`, `CONVERSION_FAILED`, `TRACK_DISCONNECTED`, unmount) discard pending tail without fabricating chunks.
6. Guard MessagePort buffer return in `finally` block to prevent uncaught port exceptions during teardown.
7. Correct documentation in `README.md` and `docs/PLAN.md` regarding memory allocation behavior, transition-band attenuation limits, and 44.1 kHz physical group delay vs buffer priming count.
8. Fix materially stale UI wording in `App.tsx` persona card while keeping conversation start button disabled.
9. Implement regression and lifecycle test suites (`npm run test:pcm`, `npm run test:lifecycle`).

---

### Implementation Details

#### 1. Polyphase Resampler Phase Wrap Correction (`frontend/src/services/pcm-converter.ts`)
- **Root Cause:** At 44.1 kHz ($441/160$, $\text{phases} = 64$), output samples with remainder $158$ or $159$ evaluated $p_0 = 63, \alpha > 0$. The resampler applied modulo wrap $p_1 = (63 + 1) \pmod{64} = 0$, blending tap $k$ of phase 63 with tap $k$ of phase 0 rather than tap $k + 1$ of phase 0 (a backward jump of 63 phases). On center tap $k=15$, this produced a coefficient of $0.2854$ instead of $0.3175$ (a 1049 PCM count glitch on output sample 119).
- **Fix:** In `createFilterTable`, allocated $\text{phases} + 1 = 65$ rows ($0..64$). Row 64 represents the continuous extension where tap $k$ matches tap $k+1$ of row 0. In `resampleBlock`, phase interpolation uses $p_1 = p_0 + 1$ directly without modulo. Both $t_0$ and $t_1$ have exact unity DC gain ($\sum = 1.0$), ensuring $C^0$ continuous interpolation across all integer sample boundaries.
- **Verification:** Verified sample 119 on an impulse input matches the continuous reference sinc value ($10,404 \pm 50$, measured $10,404$ vs buggy $9,353$). Verified 1 kHz sine preservation on 44.1 kHz input with $0.02\text{ dB}$ error (measured RMS $0.5671$ vs expected $0.5657$). Preserved 100% bit-for-bit block-boundary independence on 48 kHz and 44.1 kHz.

#### 2. Isolated Attempt-Scoped Resource Ownership (`frontend/src/services/pcm-conversion.ts`)
- **Root Cause:** `stream` was previously assigned to `this.stream` only after `audioContext.resume()` and `audioWorklet.addModule()`. Cancelling during those awaits left the physical microphone track running indefinitely. Furthermore, stale async continuations calling `teardownResources()` operated on shared fields belonging to newer attempts, and the `getUserMedia` `finally` block cleared `isPendingPermission` even if a newer attempt was already pending.
- **Fix:** Introduced `AttemptResources` (`localRes`) tracking `stream`, `audioContext`, nodes, and converter per attempt. Enforced that cancellation or failure at every await boundary (`getUserMedia`, `resume`, `addModule`) immediately terminates stream tracks via `cleanupAttemptResources(localRes)` and closes the context. Shared fields (`this.stream`, `this.audioContext`, etc.) are committed only upon complete initialization. Older attempts cannot touch newer attempt resources. `pendingPermissionAttempt` ensures older `finally` blocks cannot clear a newer attempt's pending-permission guard.

#### 3. Converter Lifecycle Hardening (`frontend/src/services/pcm-converter.ts`)
- Added `isFinished` state flag.
- `finish()` returns `[]` immediately on subsequent calls without convolving extra zero flushes or altering `outputFramesTotal`, `chunksProduced`, or `bytesProduced`.
- `push()` explicitly throws if called after `finish()` (`Cannot push to a finished PcmAudioConverter.`).
- Safely handles zero-length Float32 inputs.

#### 4. Normal Stop vs Abort Tail Discard & Session Metrics Retention (`frontend/src/services/pcm-conversion.ts`)
- **Normal Stop:** Flushes valid final partial PCM tail and captures `lastSessionStats = { ...this.converter.getStats() }` before tearing down the converter. In `emitStatistics()`, preserved metrics are displayed during `idle` state so the user/developer can review what was processed. Metrics reset to zero when a new session begins.
- **Error Aborts:** `abortWithError()` handles `OVERRUN`, `CONVERSION_FAILED`, and `TRACK_DISCONNECTED` by directly tearing down resources and disposing the converter without flushing the tail. Clears `lastSessionStats` and sets error state.
- **MessagePort Safety:** Wrapped `workletNode.port.postMessage({ type: 'return_buffer' })` in `try...catch` inside the `finally` block to protect against closed ports or detached buffers.

#### 5. Documentation & UI Corrections
- Updated `README.md` and `docs/PLAN.md` (Architecture Decision 19):
  - Accurately described memory behavior: steady-state retained $\approx 25\text{ KiB}$, transient $\approx 18\text{ KiB}$ per tick, with dynamic capacity scaling for larger public `push()` block inputs.
  - Corrected stopband attenuation claims: transition band 7.0–10.5 kHz, $> 40\text{ dB}$ attenuation above 9.5 kHz, and $> 75\text{ dB}$ stopband attenuation above 11 kHz (tested: $-77.1\text{ dB}$ @ 48k, $-78.3\text{ dB}$ @ 44.1k).
  - Clarified 44.1 kHz filter delay: physical filter group delay is 16 input samples ($15.992\text{ samples} \approx 0.36\text{ ms}$), while causal buffer priming and flush delay is 15 input samples (`Math.floor((taps - 1)/2)`), which yields an exact 16,000 output frames for 44,100 input frames.
  - Verified 16 kHz selected/native Live input target (`audio/pcm;rate=16000`), citing official Google documentation.
- Updated `frontend/src/App.tsx`: Refreshed persona card description to reflect that local microphone capture, worklet acquisition, and PCM conversion are functional in the local test cards, while live AI streaming and audio playback will be connected in subsequent checkpoints.

---

### Verification Summary

| Check / Command | Directory | Exit Code | Result Summary |
| :--- | :--- | :---: | :--- |
| `npm run typecheck` (`tsc -b --noEmit`) | `frontend/` | `0` | Passed with 0 TypeScript compilation errors. |
| `npm run test:pcm` (`test-pcm-converter.mjs`) | `frontend/` | `0` | **Passed 14/14 synthetic unit tests:** Silence zero-fill, quantization, little-endian packing, clipping, non-finite rejection, same-rate 16k pass-through, output counts across 48k/96k/44.1k, block-boundary independence (0 byte diff), 0.00% drift over 220,500 frames, dispose guards, 48k passband preservation, anti-alias suppression at 11 kHz, unsupported rate rejection, **44.1 kHz phase wrap regression test (sample 119 = 10404, RMS error 0.02 dB)**, and **idempotent finish / push-after-finish guards**. |
| `npm run test:lifecycle` (`test-pcm-lifecycle.mjs`) | `frontend/` | `0` | **Passed 7/7 lifecycle and ownership tests:** Cancellation during `resume()`, cancellation during `addModule()`, setup failure after `getUserMedia()`, overlapping old and new attempts, normal Stop session metrics preservation, new attempt metrics reset, and error abort tail discard. |
| `npm run test:worklet` (`test-worklet-synthetic.mjs`) | `frontend/` | `0` | Passed 7/7 AudioWorklet processor unit tests. |

---

### Pending Manual Checks
- **V2C3:** Owner manual WebSocket connection test (`/ws/session` handshake & ping RTT).
- **V2C4A:** Owner manual physical raw capture test.
- **V2C4B:** Owner manual physical PCM conversion test.

---

## 2026-11-09 - CallSathi V2C4B: Final Automated Verification Gate Passed

### Objectives
1. Strengthen `frontend/src/scripts/test-pcm-lifecycle.mjs`:
   - For normal Stop: Record output frames/chunks/bytes immediately before Stop and after Stop; assert the exact valid tail contribution (+43 frames, +1 chunk, +86 bytes at 48 kHz decimation) rather than merely checking totals are positive.
   - For error abort: Ingest audio leaving a pending partial tail, then trigger overrun and conversion failure; spy on prototype methods to assert that abort did NOT call `finish()` or produce additional output, and that `dispose()` was called to discard pending data.
   - Ensure tests remain deterministic, offline, and add no test-only production APIs.
2. Build current source for both backend and frontend (`npm run build`).
3. Run `npm run test:browser` against fresh builds in Headless Chrome to verify full end-to-end integration, layout stability, and preserved PCM Stop metrics.
4. Verify all backend and frontend test suites pass with zero regressions before V2C4C.

---

### Implementation Details
- **Lifecycle Suite Hardening (`frontend/src/scripts/test-pcm-lifecycle.mjs`):**
  - Spied on `PcmAudioConverterImpl.prototype.finish` and `dispose` via prototype inspection of a probe converter instance. Restored original prototype methods in `finally`.
  - **Normal Stop (Test 5):** Pre-stop metrics recorded: 2048 input frames, 640 output frames, 2 chunks, 1280 bytes. Post-stop metrics recorded: 2048 input frames, 683 output frames, 3 chunks, 1366 bytes. Asserted exact tail delta: $\Delta\text{frames} = +43$, $\Delta\text{chunks} = +1$, $\Delta\text{bytes} = +86$ (frame-aligned $43 \times 2$), with `finish()` called exactly once followed by `dispose()`. Preserved metrics retained in `idle` state.
  - **Error Abort (Test 7):**
    - Sub-case 7a (Worklet overrun): Ingested 2048 frames (leaving 35 pending frames in resampler). Triggered `overrun`. Asserted `finish()` was never called (`finishCallCount === 0`), `dispose()` was called ($\ge 1$), and metrics reset to 0.
    - Sub-case 7b (Conversion failure): Ingested 2048 valid frames, then fed a block containing `NaN`. Caught error, asserted `finish()` was never called, `dispose()` was called, and error code was `CONVERSION_FAILED`.
- **UI Copy Alignment (`frontend/src/App.tsx`):**
  - Updated disabled action explanation to `"Microphone input, live AI session streaming, and voice audio playback are not connected yet."` to satisfy browser integration test assertion while preserving the refreshed persona context.

---

### Verification Summary

| Check / Command | Directory | Exit Code | Result Summary |
| :--- | :--- | :---: | :--- |
| `npm run typecheck` (`tsc -b --noEmit`) | `frontend/` | `0` | Passed with 0 TypeScript compilation errors. |
| `npm run build` (`tsc -b && vite build`) | `frontend/` | `0` | Built production bundle in 208 ms (`dist/index.html`, `dist/assets/*`). |
| `npm run build` (`tsc`) | `backend/` | `0` | Built backend production code in `backend/dist/`. |
| `npm run test:lifecycle` (`test-pcm-lifecycle.mjs`) | `frontend/` | `0` | **Passed 7/7 lifecycle suites (including 7a overrun & 7b conversion failure aborts):** Exact tail contribution (+43 frames, +1 chunk, +86 bytes) and prototype finish/dispose call counts verified. |
| `npm run test:pcm` (`test-pcm-converter.mjs`) | `frontend/` | `0` | **Passed 14/14 synthetic tests** covering all rates, 0.00% drift, phase-wrap continuity, anti-aliasing. |
| `npm run test:worklet` (`test-worklet-synthetic.mjs`) | `frontend/` | `0` | **Passed 7/7 worklet tests** (quantum batching, overrun, buffer recycling). |
| `npm run test:browser` (`test-browser-integration.mjs`) | `frontend/` | `0` | **Passed 20/20 browser & microphone integration tests** in real Headless Chrome via CDP (health, WebSocket test, mic test, raw capture test, PCM conversion test, layout stability < 0.5px, mutual exclusion, error recovery). |
| `npm run typecheck` (`tsc --noEmit`) | `backend/` | `0` | Passed with 0 TypeScript compilation errors. |
| `npm run test:wav` (`test-wav-synthetic.ts`) | `backend/` | `0` | **Passed 4/4 synthetic WAV tests.** |
| `npm run test:ai` (`test-ai-offline.ts`) | `backend/` | `0` | **Passed 13/13 offline AI lifecycle & failure handling tests.** |
| `npm run test:session` (`test-session-gateway.ts`) | `backend/` | `0` | **Passed 12/12 WebSocket session gateway tests.** |

---

### Deferred Manual Checks
- **V2C3:** Owner manual WebSocket connection test (`/ws/session` handshake & ping RTT).
- **V2C4A:** Owner manual physical raw capture test.
- **V2C4B:** Owner manual physical PCM conversion test.

---

## 2026-11-09 - CallSathi V2C4C1: Backend WebSocket PCM Ingestion & Frame Validation Gateway

### Objectives
1. Extend the existing development-only `/ws/session` backend gateway to receive, validate, count, and discard streaming 16 kHz 16-bit mono PCM frames without connecting Gemini Live or adding browser sending yet.
2. Preserve all existing V2C3 behavior: `session.ready` protocolVersion 1, `session.ping/pong`, strict Origin check, development-only restriction, heartbeat, 8 KiB `maxPayload`, and bounded graceful shutdown.
3. Add explicit JSON `audio.start` handshake: validate 16000 Hz, mono (1 ch), 16-bit signed LE (`pcm_s16le`), 320 samples per chunk. Reject all unsupported formats with close code 1008 (`Unsupported audio format`). Reply with `audio.ready` carrying a unique server-generated `streamId`.
4. Accept binary audio frames only while stream is active:
   - Ordinary frames must be exactly 640 bytes (20 ms, 320 samples).
   - Terminal partial chunk rule: accept at most one final partial frame of even length 2–638 bytes (matching V2C4B `finish()` output). Reject any frames after the terminal partial chunk (code 1008). Empty (0 B), odd-byte, or oversized (> 640 B) frames strictly rejected (code 1008).
   - Reject binary frames without active stream (code 1003).
5. Stream teardown & summary: `audio.stop` carrying matching `streamId`, replying with `audio.stopped` (`streamId`, `chunksReceived`, `sampleFrames`, `pcmBytes`, and exact non-rounded `durationMs = sampleFrames / 16`).
6. Permit fresh `audio.start` on the same socket after `audio.stopped` with new `streamId` and reset counters.
7. Separate rate limits: preserve 30-msg/10s JSON control limit while adding an independent audio frame rate limiter (default: 100 frames / 1s window, providing 2.0x real-time burst allowance for 50 fps audio). 50 fps audio delivery does not consume control message budget.
8. Synchronous count-only processing: zero buffer retention, zero audio content logging, zero recordings, no per-frame ACKs. Per-stream state cleared on disconnect, error, or shutdown.
9. Extend test suite in `backend/src/scripts/test-session-gateway.ts` to 23 tests covering all protocol and error cases.

---

### Implementation Details
- **Gateway Service (`backend/src/services/session/session-gateway.ts`):**
  - Added types: `AudioFormatSpec`, `AudioStartMessage`, `AudioReadyMessage`, `AudioStopMessage`, `AudioStoppedMessage`.
  - Added `ActiveAudioStream` interface (`streamId`, `chunksReceived`, `sampleFrames`, `pcmBytes`, `terminalPartialReceived`) on `ManagedWebSocket`.
  - Added `audioRateLimitMaxFrames` (100) and `audioRateLimitWindowMs` (1000) options to `SessionGatewayOptions`.
  - Implemented `handleAudioFrame(ws, data)` for binary frames:
    - Rejects binary with code 1003 when no stream is active.
    - Evaluates rolling audio rate limit against `audioFrameTimestamps`.
    - Enforces terminal partial chunk lock: any frame received after `terminalPartialReceived` is rejected with code 1008 (`Audio frame received after terminal partial chunk`).
    - Measures byte length without retaining buffers: rejects 0 B (empty), odd byte lengths, and lengths > 640 B.
    - Full frames (640 B) increment `chunksReceived++`, `sampleFrames += 320`, `pcmBytes += 640`.
    - Partial frames (even 2–638 B) set `terminalPartialReceived = true`, increment `chunksReceived++`, `sampleFrames += len / 2`, `pcmBytes += len`.
  - In `handleClientMessage`:
    - Dispatches binary frames to `handleAudioFrame` without incrementing JSON control rate timestamps.
    - Handles `audio.start`: rejects duplicate starts (code 1008); strictly validates `sampleRate === 16000`, `channels === 1`, `bitDepth === 16`, `encoding === 'pcm_s16le'`, `samplesPerChunk === 320`, and `byteOrder === 'little-endian'`; initializes `activeAudioStream` with new UUID `streamId`; sends `audio.ready`.
    - Handles `audio.stop`: validates active stream and `streamId` match; computes `durationMs = sampleFrames / 16`; sends `audio.stopped`; sets `activeAudioStream = null`.
- **Test Suite (`backend/src/scripts/test-session-gateway.ts`):**
  - Expanded from 12 to 23 comprehensive offline tests.
  - Added tests for full stream lifecycle, same-socket restart, terminal partial chunk exact duration (42.6875 ms), frame after terminal partial rejection, wrong format rejections, malformed frames (0 B, odd length, oversized), duplicate start rejection, stop validation, binary after stop rejection, interleaved ping/pong during audio, control vs audio rate limit separation, disconnect cleanup, and active-audio graceful shutdown.

---

### Verification Summary

| Check / Command | Directory | Exit Code | Result Summary |
| :--- | :--- | :---: | :--- |
| `npm run typecheck` (`tsc --noEmit`) | `backend/` | `0` | Passed with 0 TypeScript compilation errors. |
| `npm run build` (`tsc`) | `backend/` | `0` | Built backend production code in `backend/dist/`. |
| `npm run test:session` (`test-session-gateway.ts`) | `backend/` | `0` | **Passed 23/23 WebSocket gateway tests:** Valid start, 5 full frames (1600 frames, 3200 B, 100 ms), same-socket restart (640 frames, 1280 B, 40 ms), terminal partial chunk (683 frames, 1366 B, 42.6875 ms non-rounded duration), terminal partial violation (code 1008), wrong formats (code 1008), malformed frames (code 1008), duplicate start (code 1008), stop validation (code 1008), binary after stop (code 1003), interleaved control ping during streaming, separate rate limits, disconnect cleanup, and graceful shutdown. |
| `npm run test:wav` (`test-wav-synthetic.ts`) | `backend/` | `0` | Passed 4/4 synthetic WAV tests. |
| `npm run test:ai` (`test-ai-offline.ts`) | `backend/` | `0` | Passed 13/13 offline AI lifecycle & failure handling tests. |
| `npm run typecheck` (`tsc -b --noEmit`) | `frontend/` | `0` | Passed with 0 TypeScript compilation errors. |
| `npm run build` (`tsc -b && vite build`) | `frontend/` | `0` | Built frontend production bundle in `dist/`. |
| `npm run test:browser` (`test-browser-integration.mjs`) | `frontend/` | `0` | **Passed 20/20 browser & microphone integration tests** in Headless Chrome via CDP (verifying V2C3 WebSocket connection and ping/pong compatibility). |
| `npm run test:lifecycle` (`test-pcm-lifecycle.mjs`) | `frontend/` | `0` | Passed 7/7 lifecycle suites. |
| `npm run test:pcm` (`test-pcm-converter.mjs`) | `frontend/` | `0` | Passed 14/14 synthetic converter tests. |
| `npm run test:worklet` (`test-worklet-synthetic.mjs`) | `frontend/` | `0` | Passed 7/7 worklet tests. |

---

### Checkpoint Status
- **V2C4C1:** IMPLEMENTED and VERIFIED with 23/23 automated backend tests.
- **V2C4C2 (Browser PCM Streaming):** Pending implementation. Full V2C4C checkpoint remains open.
- **Deferred Manual Checks:** V2C3, V2C4A, and V2C4B manual checks remain pending owner execution.

---

## 2026-11-09 - CallSathi V2C4C1: Rate-Limit Per-Connection Persistence & Log Sanitization Hardening

### Objectives
1. Fix audio frame rate-limit bypass on same-socket stream restart: `audio.start` previously reset `ws.audioFrameTimestamps = []`, allowing clients to bypass the 100 frames/sec limit by stopping and immediately starting a new stream on the same connection.
2. Persist `audioFrameTimestamps` across `audio.stop` and subsequent `audio.start` on the same connection with rolling-window expiry; clear timestamps only on connection close.
3. Remove stale gateway docstring comment claiming all binary messages are rejected.
4. Sanitize rejection logs in `audio.start` (log fixed diagnostic fields instead of raw client format object), `audio.stop` (slice client-supplied `streamId` to 64 chars), and default message handler (slice `msg.type` to 64 chars) to prevent unbounded client payloads in logs.
5. Add explicit offline regression coverage in `test-session-gateway.ts`:
   - **Test 21C (Regression):** Stream 1 sends 5 frames (reaching limit), stops; Stream 2 immediately starts on same connection with new `streamId` and sends 1 frame before the 1000 ms window expires; asserts connection is closed with code 1008 (`Audio frame rate limit exceeded`).
   - **Test 21D (Legitimate Restart):** Stream 1 sends 5 frames, stops; wait 1100 ms for rolling window to expire; Stream 2 starts on same connection, sends 2 frames and stops; asserts successful completion (`chunksReceived: 2`, `durationMs: 40`).
6. Run all backend and frontend verification suites to ensure zero regressions.

---

### Implementation Details
- **Gateway Service (`backend/src/services/session/session-gateway.ts`):**
  - Removed `ws.audioFrameTimestamps = [];` from `case 'audio.start':`. Per-connection frame history now persists across stream restarts. Per-stream counters (`streamId`, `chunksReceived`, `sampleFrames`, `pcmBytes`, `terminalPartialReceived`) continue to initialize cleanly for each stream.
  - Updated gateway class header docstring: removed stale text asserting binary messages are rejected; accurately documented that validated 16 kHz mono PCM16 binary frames are ingested during active streams and rejected outside active streams.
  - Sanitized `logger.warn` calls:
    - `audio.start` invalid format log: outputs `{ sampleRate, channels, bitDepth, encoding: String(encoding).slice(0, 32), samplesPerChunk }` rather than dumping uninspected client format objects.
    - `audio.stop` invalid stream log: truncates `receivedStreamId` with `String(msg.streamId).slice(0, 64)`.
    - Default unrecognized message log: truncates `msg.type` with `String((msg as any).type).slice(0, 64)`.
- **Test Suite (`backend/src/scripts/test-session-gateway.ts`):**
  - Updated suite header documentation and split Test 21 into:
    - 21A: Control limit independence (15 audio frames do not consume 10-message control budget).
    - 21B: Audio frame rate limit enforcement (6 frames in 1000 ms window closes with code 1008).
    - 21C: Rate limit persistence across same-socket stream restart (immediate restart cannot exceed window quota; closes with code 1008).
    - 21D: Legitimate same-socket restart after rolling-window expiry (1100 ms wait allows 2 frames cleanly).

---

### Verification Summary

| Check / Command | Directory | Exit Code | Result Summary |
| :--- | :--- | :---: | :--- |
| `npm run typecheck` (`tsc --noEmit`) | `backend/` | `0` | Passed with 0 TypeScript compilation errors. |
| `npm run build` (`tsc`) | `backend/` | `0` | Built backend production code in `backend/dist/`. |
| `npm run test:session` (`test-session-gateway.ts`) | `backend/` | `0` | **Passed 23/23 tests**, including 21C regression test (rate-limit bypass prevented) and 21D (clean restart after rolling-window expiry). |
| `npm run test:wav` (`test-wav-synthetic.ts`) | `backend/` | `0` | Passed 4/4 synthetic WAV tests. |
| `npm run test:ai` (`test-ai-offline.ts`) | `backend/` | `0` | Passed 13/13 offline AI lifecycle & failure handling tests. |
| `npm run typecheck` (`tsc -b --noEmit`) | `frontend/` | `0` | Passed with 0 TypeScript compilation errors. |
| `npm run build` (`tsc -b && vite build`) | `frontend/` | `0` | Built frontend production bundle in `dist/`. |
| `npm run test:browser` (`test-browser-integration.mjs`) | `frontend/` | `0` | Passed 20/20 browser & microphone integration tests in Headless Chrome via CDP. |
| `npm run test:lifecycle` (`test-pcm-lifecycle.mjs`) | `frontend/` | `0` | Passed 7/7 lifecycle suites. |
| `npm run test:pcm` (`test-pcm-converter.mjs`) | `frontend/` | `0` | Passed 14/14 synthetic converter tests. |
| `npm run test:worklet` (`test-worklet-synthetic.mjs`) | `frontend/` | `0` | Passed 7/7 worklet tests. |

---

### Checkpoint Status
- **V2C4C1:** VERIFIED with hardened per-connection rate-limit persistence and sanitized logging.
- **V2C4C2:** IMPLEMENTED and VERIFIED (browser-to-backend PCM streaming, server summary confirmation, 4-way mutual exclusion, zero buffer retention).
- **V2C4C Overall:** IMPLEMENTED.
- **Deferred Manual Checks:** V2C3, V2C4A, and V2C4B manual checks remain pending owner execution.

---

## 2026-11-09 - CallSathi V2C4C2: Browser-to-Backend PCM Audio Streaming Flow & Four-Way Mutual Exclusion

### Objectives
1. Implement browser-to-backend PCM audio streaming flow (V2C4C2) connecting the local 16 kHz mono 16-bit PCM converter to the backend WebSocket session gateway (`/ws/session`).
2. Add a separate, clearly labelled **PCM Streaming Test** flow and card in `frontend/src/App.tsx`.
3. Extend `SessionSocketManager` in `frontend/src/services/session-socket.ts` with audio lifecycle methods:
   - `startAudioStream(timeoutMs)`: sends JSON `audio.start` with exact C1 format specification, awaits `audio.ready` with server-generated `streamId` within bounded timeout, enforces one active stream per connection.
   - `sendAudioFrame(chunk)`: transmits raw 640-byte binary PCM frames over WebSocket without buffering.
   - `stopAudioStream(streamId, timeoutMs)`: sends JSON `audio.stop`, awaits `audio.stopped` with confirmed server summary metrics.
   - `getActiveAudioStream()`: tracks currently active stream state.
4. Integrate with `PcmConversionManager` using a non-accumulating `onChunk?: (chunk: Uint8Array) => void` consumer callback, reusing the existing `AudioWorklet` processor and rational polyphase FIR resampler with zero duplicate DSP code and zero memory accumulation.
5. Strict handshake sequencing: Send `audio.start` and await `audio.ready` *before* requesting browser microphone permissions or acquiring hardware audio tracks. If permission is denied, cleanly close the backend stream.
6. Display client transmitted metrics (`chunksSent`, `bytesSent`, `durationSeconds`) and backend confirmed summary metrics (`chunksReceived`, `pcmBytes`, `durationMs`) upon Stop, preserving values in `idle` state for developer review.
7. Enforce four-way mutual exclusion among Microphone Test, Raw Audio Capture Test, local PCM Conversion Test, and PCM Streaming Test across both UI button states and service-level start guards.
8. Require an established WebSocket connection before starting PCM streaming, with clear UI callout.
9. Support clean consecutive stream restarts on the same open WebSocket connection.
10. Ensure immediate teardown of microphone tracks and AudioContext if WebSocket disconnects or errors mid-stream.
11. Build a dedicated offline unit & lifecycle test suite (`test-pcm-streaming.mjs`) and expand browser integration tests (`test-browser-integration.mjs`).

---

### Implementation Details
- **Session Socket Service (`frontend/src/services/session-socket.ts`):**
  - Added types: `AudioFormatSpec`, `AudioReadyEvent`, `AudioStoppedSummary`.
  - Added callbacks: `onAudioStreamClosed?: (reason: string) => void`.
  - Implemented `startAudioStream`, `sendAudioFrame`, `stopAudioStream`, and `getActiveAudioStream`.
  - Handled incoming `audio.ready` and `audio.stopped` JSON control messages with format validation and timer cleanup.
  - Ensured in-flight start/stop promises reject and active streams clear if the socket drops or disconnects.
- **PCM Conversion Service (`frontend/src/services/pcm-conversion.ts`):**
  - Added `onChunk?: (chunk: Uint8Array) => void` to `PcmConversionCallbacks`.
  - Dispatches generated 20 ms PCM chunks from `push()` and final tail chunk from `finish()` to `onChunk` without client accumulation, maintaining zero-buffer retention.
- **PCM Streaming Service & Hook (`frontend/src/services/pcm-streaming.ts`, `frontend/src/hooks/usePcmStreaming.ts`):**
  - Built `PcmStreamingManager` orchestrating handshake $\to$ mic permission $\to$ streaming $\to$ stop $\to$ server summary.
  - Created `usePcmStreaming` hook providing reactive state, statistics, and error reporting with `pagehide` and unmount cleanup.
- **UI & Layout Stabilization (`frontend/src/App.tsx`, `frontend/src/App.css`):**
  - Added `PCM Streaming Test` card (`.stream-card`, `.stream-pill`) with status badges (`Idle`, `Starting`, `Requesting`, `Active (streaming)`, `Stopping`, `Error`).
  - Added prerequisite notice when WebSocket is disconnected.
  - Added four-way mutual exclusion notices and disabled states across all four audio cards.
  - Added stream statistics grid displaying live transmitted metrics alongside confirmed server summary metrics.
  - Verified layout stability during active streaming ($< 0.5\text{px}$ deviation across animation frames).
- **Test Automation (`frontend/src/scripts/test-pcm-streaming.mjs`, `frontend/src/scripts/test-browser-integration.mjs`):**
  - Created `test-pcm-streaming.mjs` covering disconnected start rejection, valid handshake, duplicate stream rejection, binary frame send, server summary parsing, same-socket restart, socket close cleanup, mic permission denial cleanup, and metrics reset.
  - Expanded `test-browser-integration.mjs` with Step 21 covering initial UI state, prerequisite enforcement, socket connect, mutual exclusion, active streaming frame transmission, layout stability, server confirmation verification (40 chunks sent matching 40 chunks confirmed), and clean same-socket restart.

---

### Verification Summary

| Check / Command | Directory | Exit Code | Result Summary |
| :--- | :--- | :---: | :--- |
| `npm run typecheck` (`tsc -b --noEmit`) | `frontend/` | `0` | Passed with 0 TypeScript compilation errors. |
| `npm run build` (`tsc -b && vite build`) | `frontend/` | `0` | Built production bundle in 335 ms (`dist/index.html`, `dist/assets/*`). |
| `npm run test:streaming` (`test-pcm-streaming.mjs`) | `frontend/` | `0` | **Passed all tests:** SessionSocketManager audio methods, PcmStreamingManager lifecycle, zero buffer accumulation, tail flush, server summary, and clean restart. |
| `npm run test:browser` (`test-browser-integration.mjs`) | `frontend/` | `0` | **Passed 21/21 integration suites** in real Headless Chrome via CDP, including Step 21 end-to-end PCM streaming test against backend gateway on port 4000. |
| `npm run test:worklet` (`test-worklet-synthetic.mjs`) | `frontend/` | `0` | Passed 7/7 AudioWorklet processor unit tests. |
| `npm run test:pcm` (`test-pcm-converter.mjs`) | `frontend/` | `0` | Passed 14/14 synthetic converter tests. |
| `npm run test:lifecycle` (`test-pcm-lifecycle.mjs`) | `frontend/` | `0` | Passed 7/7 lifecycle suites. |
| `npm run typecheck` (`tsc --noEmit`) | `backend/` | `0` | Passed with 0 TypeScript compilation errors. |
| `npm run build` (`tsc`) | `backend/` | `0` | Built backend production code in `backend/dist/`. |
| `npm run test:session` (`test-session-gateway.ts`) | `backend/` | `0` | **Passed 23/23 tests** covering WebSocket gateway, rate limits, audio ingestion, and graceful shutdown. |
| `npm run test:wav` (`test-wav-synthetic.ts`) | `backend/` | `0` | Passed 4/4 synthetic WAV tests. |
| `npm run test:ai` (`test-ai-offline.ts`) | `backend/` | `0` | Passed 13/13 offline AI lifecycle & failure handling tests. |

---

### Checkpoint Status
- **V2C4C (WebSocket PCM audio streaming):** IMPLEMENTED and VERIFIED (both V2C4C1 backend ingestion gateway and V2C4C2 browser-to-backend streaming verified).
- **V2C4D (Backend audio bridge to Gemini Live):** Ready to implement in next checkpoint.
- **Deferred Manual Checks:** V2C3, V2C4A, and V2C4B physical microphone checks remain pending owner execution.

---

## 2026-12-09 — CallSathi V2C4D and V2.5 browser voice conversation

- Added a development conversation mode on `/ws/session` that forwards validated 16 kHz microphone frames to Gemini Live. The browser plays 24 kHz PCM replies and clears scheduled audio on interruption.
- Added **Start conversation** and **End conversation** to the Everyday Hinglish interface. Cancel and disconnect release capture, playback, and the Gemini session.
- Both builds, typechecks, the backend gateway, offline AI and WAV suites, the frontend audio suites, and the full Headless Chrome suite passed. The browser test exercised the voice flow with a simulated provider.
- A live bridge smoke test with `gemini-3.8-live` sent 309 PCM chunks from an AI-generated speech fixture and received 311,040 bytes of spoken reply audio. Testing with a physical microphone and speakers is pending.

---

## 2026-12-10 — CallSathi V3: Saved Conversations, Dual-Track GridFS WAVs, Transcripts, Summaries & Read APIs

### Owner V2 Confirmation
- Owner confirmed that physical microphone and speaker conversation worked properly and CallSathi replied clearly. Milestone V2 (Checkpoint 2.5) marked **`VERIFIED`** in `docs/PLAN.md`.

### Objectives
1. Persist each browser voice conversation using the official `mongodb` Node.js driver (`MongoClient` singleton, `calls`, `call_transcript_entries`, and GridFS `call_audio` bucket) so records, transcripts, summaries, and playable audio survive page refreshes and backend restarts.
2. Extend the `/ws/session` conversation lifecycle with reliable idempotent finalization (`user_end`, `browser_disconnect`, `provider_error`, `server_shutdown`), returning `callId` in `audio.ready` and `conversation.finalized` on `audio.stop` before the browser closes its socket.
3. Capture Gemini Live `inputTranscription` and `outputTranscription` into `call_transcript_entries`, record separate 16 kHz caller and 24 kHz assistant WAV tracks via bounded temp files, generate concise post-call summaries asynchronously after session close, and expose V4 Read APIs (`GET /api/calls*`).

### Implementation Details
- **Database Config & Reusable Client (`backend/src/config/database.ts`, `backend/src/services/db/mongo-client.ts`, `backend/.env.example`):**
  - Added lazy validation for `MONGODB_URI` and `MONGODB_DB_NAME`.
  - Managed one reusable `MongoClient` per process with unique `callId` and newest-first `{ startedAt: -1, _id: -1 }` indexes on `calls`, and `{ callId: 1, arrivalOrder: 1 }` unique index on `call_transcript_entries`.
  - Wired `closeDatabase()` into `backend/src/server.ts` graceful shutdown after `sessionGateway.close()`.
- **WAV Streaming Utility (`backend/src/utils/wav.ts`):**
  - Added `createWavHeader()` (reused by `createWavBuffer()`) and `writeWavFromPcmFile()` using 64 KiB streaming I/O so full calls are never buffered in memory.
- **Recordings, Transcripts, Summaries & Repository (`backend/src/services/calls/`):**
  - `call-types.ts`: Defined `CallRecord`, `TranscriptEntry`, `AudioTrackMetadata`, and `ConversationFinalizedMessage`.
  - `pcm-track-recorder.ts`: Implemented `PcmTrackRecorder` writing PCM chunks incrementally to call-owned temp files via a bounded async queue (`2 MiB` queue cap, `64 MiB` file cap), streaming WAV assembly, GridFS upload, and isolated temp cleanup.
  - `transcript-collector.ts`: Implemented `TranscriptCollector` capturing incremental `inputTranscription` and `outputTranscription` chunks across multi-part `serverContent` events with `arrivalOrder` and `timestampMs` relative to call start (`available | partial | unavailable`).
  - `call-summary.service.ts`: Implemented `generateCallSummary()` using `GEMINI_SUMMARY_MODEL` (default `gemini-3.1-flash-lite-preview` after live testing confirmed `gemini-2.5-flash` returned 404 NOT_FOUND and `gemini-flash-latest` exceeded 15s timeout whereas `gemini-3.1-flash-lite-preview` completed in ~1.5s).
  - `call-repository.ts`: Implemented `MongoCallRepository` (`calls`, `call_transcript_entries`, GridFS `call_audio` upload/download, and validated newest-first keyset cursor pagination).
- **Gateway & Gemini Live (`backend/src/services/ai/gemini-live.service.ts`, `backend/src/services/session/session-gateway.ts`):**
  - Added `enableTranscription: true` (`inputAudioTranscription: {}`, `outputAudioTranscription: {}`) for conversation sessions.
  - Created active `calls` record prior to `audio.ready` (returning `callId`); kept live call active even if DB fails and reported failures via `conversation.finalized`.
  - Implemented single-promise idempotent `finalizeConversation()` handling `user_end`, `browser_disconnect`, `provider_error`, and `server_shutdown` (plus duplicate `audio.stop` safety).
- **V4 Read APIs (`backend/src/routes/calls.routes.ts`, `backend/src/app.ts`):**
  - Added `GET /api/calls`, `GET /api/calls/:callId`, `GET /api/calls/:callId/transcript`, `GET /api/calls/:callId/audio/caller`, and `GET /api/calls/:callId/audio/assistant` with bounded query/UUID validation, JSON error responses, `audio/wav` GridFS streaming, and local-dev scoping.
- **Browser Finalization Handshake & UI (`frontend/src/services/session-socket.ts`, `pcm-streaming.ts`, `hooks/useVoiceConversation.ts`, `App.tsx`):**
  - Added `stopConversationStream()` and `conversation.finalized` handling so **End conversation** transitions through `stopping` (`Saving conversation…`), waits for save confirmation before closing the socket, and shows clear success or database-failure feedback (`"Call saved."` vs `"Call ended, but saving failed..."`). Preserved V2C4C2 PCM Streaming Test behavior.

### Verification Summary

| Check / Command | Directory | Exit Code | Result Summary |
| :--- | :--- | :---: | :--- |
| `npm run typecheck` (`tsc --noEmit`) | `backend/` | `0` | Passed with 0 errors. |
| `npm run build` (`tsc`) | `backend/` | `0` | Built CommonJS output in `backend/dist/`. |
| `npm run test:wav` (`test-wav-synthetic.ts`) | `backend/` | `0` | Passed 4/4 WAV validation/creation tests. |
| `npm run test:ai` (`test-ai-offline.ts`) | `backend/` | `0` | Passed 13/13 offline AI lifecycle tests. |
| `npm run test:session` (`test-session-gateway.ts`) | `backend/` | `0` | Passed 23/23 WebSocket session gateway tests. |
| `npm run test:calls` (`test-saved-conversations.ts`) | `backend/` | `0` | Passed all V3 integration tests against local MongoDB: lazy config validation, `user_end`, multi-part transcripts, dual GridFS WAV validation via `parseWavHeader`, Read API pagination & 400/404 handling, duplicate `audio.stop`, `browser_disconnect`, `provider_error`, `server_shutdown`, partial/unavailable transcript states, MongoDB write failure, GridFS upload failure, and summary failure. |
| Live Gemini + MongoDB restart test (`verify-v3-real-call.ts`) | `scratch` | `0` | Streamed real 16 kHz spoken audio to `gemini-3.8-live` (`callId=4d039191-e03c-499d-8800-45531c3ec0c0`), received 22 reply chunks (322,080 B), captured caller & assistant transcripts, generated `complete` summary via `gemini-3.1-flash-lite-preview`, restarted backend + `MongoClient`, and verified retrieval of call record, transcript, and both WAV tracks (`16000 Hz` 7.38s & `24000 Hz` 6.71s) via `/api/calls*`. |
| `npm run typecheck` (`tsc -b --noEmit`) | `frontend/` | `0` | Passed with 0 errors. |
| `npm run build` (`tsc -b && vite build`) | `frontend/` | `0` | Built production bundle (`313.62 kB` JS, `16.89 kB` CSS). |
| `npm run test:worklet` | `frontend/` | `0` | Passed 7/7 AudioWorklet tests. |
| `npm run test:pcm` | `frontend/` | `0` | Passed 14/14 PCM converter tests. |
| `npm run test:lifecycle` | `frontend/` | `0` | Passed 7/7 lifecycle tests. |
| `npm run test:streaming` | `frontend/` | `0` | Passed all streaming + V3 `conversation.finalized` handshake tests. |
| `npm run test:browser` | `frontend/` | `0` | Passed Headless Chrome CDP integration suite (note: Step 5 simulated voice round trip was skipped automatically because an existing backend process was running on port 4000). |

### Notes / Configuration Requirement
- Add `MONGODB_URI=mongodb://127.0.0.1:27017` and `MONGODB_DB_NAME=callsathi` to your local `backend/.env` and restart the running backend (`dist/server.js`) to persist calls from the browser UI into local MongoDB.


---

## 2026-12-10 — CallSathi V4: Next.js App Router Migration, Personal Dashboard Redesign & Audio Review Views

### Objectives
1. Migrate `frontend/` from Vite SPA to Next.js 16 App Router (`next dev -p 5173` / `next start -p 5173`), preserving strict `http://localhost:5173` origin alignment with the Express + `ws` backend.
2. Adopt Tailwind CSS v4, selected `shadcn/ui` primitives (`radix-ui`), `motion` (`motion/react` with reduced-motion support), and `lucide-react` icons while replacing `VITE_API_BASE_URL` with `NEXT_PUBLIC_API_BASE_URL` and removing Vite-specific `import.meta.env` worklet URL resolution.
3. Deliver `/` (focused Everyday Hinglish voice assistant + secondary collapsible diagnostics), `/calls` (V3 paginated call history list), and `/calls/[callId]` (call status, summary, speaker-ordered transcript, and separate 16 kHz caller & 24 kHz assistant WAV players) with honest empty/loading/unavailable/failure states and zero invented AI content.

### Implementation Details
- **Next.js App Router & UI Stack (`frontend/`):**
  - Replaced Vite config/entrypoint boilerplate with `next.config.ts`, `postcss.config.mjs`, `tsconfig.json` (`@/*` aliases), `components.json`, `src/app/globals.css`, `src/app/layout.tsx`, `src/app/icon.svg`, and `src/components/ui/` (`button`, `badge`, `card`, `collapsible`, `separator`, `skeleton`).
  - Updated `frontend/src/api/health.ts` (`NEXT_PUBLIC_API_BASE_URL` + safe localhost-only test override helper `getApiBaseUrl()`), added `frontend/src/api/calls.ts` matching exact V3 `/api/calls*` contracts, and updated `raw-audio-worklet.ts` and `pcm-conversion.ts` to resolve `/worklets/audio-capture-processor.js` from Next.js `public/`.
- **Calm Voice Console & Purposeful Motion (`live-conversation-stage.tsx`, `app-shell.tsx`, `diagnostics-workbench.tsx`):**
  - Added playback state callbacks (`onPlaybackChange`) to `pcm-playback.ts` and enriched `useVoiceConversation.ts` with genuine `activity` state transitions (`connecting`, `requesting`, `listening`, `speaking`, `interrupted`, `stopping`) and call timer tracking.
  - Updated `useMicrophone.ts` + added `src/components/input-meter.tsx` so 22 Hz meter updates animate purely via direct ref `scaleX` transforms without React render churn.
  - Fixed `MicrophoneManager.destroy()` in `src/services/microphone.ts` to call `setState('idle')` so React state stays accurate on `pagehide` and Next.js App Router unmount cleanup.
- **V4 Call Inbox & Detail Pages (`calls-list-view.tsx`, `call-detail-view.tsx`, `src/app/calls/`):**
  - Built `/calls` with skeleton loading, empty state, error + Retry recovery, summary preview, transcript/audio availability indicators, and `nextCursor` pagination.
  - Built `/calls/[callId]` with metadata, post-call summary states (`complete | pending | unavailable | failed`), speaker-ordered `Caller` / `CallSathi` transcript entries, 404/invalid UUID states, and dual cross-origin `<audio controls crossOrigin="anonymous">` WAV players compatible with Express `helmet()` + `cors()`.
- **Browser Integration Verification (`frontend/src/scripts/test-browser-integration.mjs`):**
  - Migrated `test-browser-integration.mjs` from `frontend/dist` static server to `next start` against an isolated Express + `SessionGateway` + `createCallsRouter` server (`inMemoryCallStore`) using real WAV output and real `TranscriptCollector` / `PcmTrackRecorder` pipelines.

### Verification Summary (All Executed After Final Code Changes)

| Check / Command | Directory | Exit Code | Result Summary |
| :--- | :--- | :---: | :--- |
| `npm.cmd --prefix backend run typecheck` | `backend/` | `0` | Passed (`tsc --noEmit`). |
| `npm.cmd --prefix backend run build` | `backend/` | `0` | Compiled CommonJS output in `backend/dist/`. |
| `npm.cmd --prefix backend run test:wav` | `backend/` | `0` | Passed 4/4 WAV header & validation tests. |
| `npm.cmd --prefix backend run test:ai` | `backend/` | `0` | Passed 13/13 offline AI lifecycle & failure tests. |
| `npm.cmd --prefix backend run test:session` | `backend/` | `0` | Passed 23/23 WebSocket gateway & PCM ingestion tests. |
| `npm.cmd --prefix backend run test:calls` | `backend/` | `0` | Passed all V3 MongoDB persistence, transcription, WAV GridFS & Read API tests against local MongoDB. |
| `npm.cmd --prefix frontend run typecheck` | `frontend/` | `0` | Passed (`next typegen && tsc --noEmit`). |
| `npm.cmd --prefix frontend run lint` | `frontend/` | `0` | Passed (`oxlint`, 0 errors, 26 warnings across 43 files). |
| `npm.cmd --prefix frontend run build` | `frontend/` | `0` | Built Next.js 16.5.1 Turbopack production app (`/`, `/calls`, `/calls/[callId]`, `/icon.svg`). |
| `npm.cmd --prefix frontend run test:worklet` | `frontend/` | `0` | Passed 7/7 AudioWorklet processor unit tests. |
| `npm.cmd --prefix frontend run test:pcm` | `frontend/` | `0` | Passed 14/14 multi-rate polyphase FIR & PCM tests. |
| `npm.cmd --prefix frontend run test:lifecycle` | `frontend/` | `0` | Passed 7/7 PCM manager ownership & cleanup tests. |
| `npm.cmd --prefix frontend run test:streaming` | `frontend/` | `0` | Passed WebSocket audio protocol & conversation finalization tests. |
| `npm.cmd --prefix frontend run test:browser` | `frontend/` | `0` | Passed end-to-end Headless Chrome CDP integration on Next.js production server (live simulated call, 24 kHz playback, interruption, save confirmation, DB failure warning, `/calls` empty + populated, `/calls/[callId]` summary + transcript + dual WAV `<audio>` readiness + 404 + unavailable state, expanded diagnostics, WebSocket RTT, mic meter + `<0.5px` layout stability, AudioWorklet raw capture, PCM conversion/streaming, navigation unmount & `pagehide` track cleanup, mobile `375x812` & desktop `1280x800` zero overflow, zero console errors). Note: Existing owner background processes on ports 5173 (prior Vite server PID 29088) and 4000 (backend server PID 35856) were preserved untouched; `test:browser` automatically bound ephemeral localhost ports for Next.js and test backend. |

### Pending Owner Live-Device Checks
- Stop the prior background Vite dev server (PID `29088`) on port `5173` and start the new Next.js frontend (`npm run dev` in `frontend/`), ensure backend is running (`backend/` on port `4000` with MongoDB + Gemini credentials), and test a live physical microphone + speaker call on `/`, interruption during speech, `"Call saved."` confirmation, `/calls`, and playing caller/assistant recordings on `/calls/[callId]`.

---

## 2026-12-10 — Receptionist Guardrails, Confirmed End-Call Flow, Backend Persistence Restart & Restrained UI Redesign

### Root Cause Analysis & Backend Recovery
- **404 on `GET /api/calls` & Calls Not Saved:** Diagnosed stale pre-V3 Node backend process (PID `35856`, started prior to V3 routes) listening on port `4000`, AND missing `MONGODB_URI` / `MONGODB_DB_NAME` entries in `backend/.env` (verified by boolean key presence check without reading/exposing secret values).
- **Resolution:** Verified local MongoDB `127.0.0.1:27017` readiness (`ping`), appended `MONGODB_URI=mongodb://127.0.0.1:27017` and `MONGODB_DB_NAME=callsathi` to `backend/.env`, stopped stale PID `35856`, rebuilt `backend/dist/`, and started fresh `node dist/server.js` on port `4000` (`GET /api/health` -> `200`, `GET /api/calls` -> `200`).

### Implemented Changes
- **Receptionist System Instruction & Persona Preservation ([assistant-persona.ts](file:///d:/CALLai-Project/backend/src/config/assistant-persona.ts)):**
  - Added `CONFIGURED_OWNER_CONTEXT`, `RECEPTIONIST_GUARDRAILS`, `END_CALL_TOOL_GUIDANCE`, and `buildConversationSystemInstruction()` while keeping approved persona IDs (`callsathi-hinglish-female-v1` active, `callsathi-hindi-classic-v1` backup) and diagnostic greeting definitions untouched.
  - Enforced owner-receptionist scope: greet caller, collect name/reason/message/optional callback details one question at a time in Hindi/Hinglish, confirm captured details, deflect unrelated trivia/maths without answering, never fabricate unconfigured owner details, ask `"Aur kuch batana hai, ya main call end kar doon?"` before ending, continue if caller requests, or honor direct hang-up requests.
- **Confirmed Gemini Live `end_call` Tool & Finalization ([gemini-live.service.ts](file:///d:/CALLai-Project/backend/src/services/ai/gemini-live.service.ts), [session-gateway.ts](file:///d:/CALLai-Project/backend/src/services/session/session-gateway.ts), [call-types.ts](file:///d:/CALLai-Project/backend/src/services/calls/call-types.ts)):**
  - Declared Gemini Live function tool `end_call` (`END_CALL_FUNCTION_DECLARATION`) when `enableEndCallTool: true` and exposed `sendToolResponse()` on `LiveSessionHandle`.
  - Updated `SessionGateway` to accept `end_call` only on the active conversation, ignore duplicate calls safely, stop forwarding upstream PCM frames (`toolCallPending`) to avoid Live WebSocket `1008` policy errors, emit `conversation.ending`, allow final goodbye audio to complete (`turnComplete` / bounded ceiling), emit `conversation.end_requested`, and finalize idempotently with `endReason: 'assistant_end'` and `status: 'completed'`.
- **Browser Goodbye Drain & Early Capture Stop ([pcm-playback.ts](file:///d:/CALLai-Project/frontend/src/services/pcm-playback.ts), [pcm-streaming.ts](file:///d:/CALLai-Project/frontend/src/services/pcm-streaming.ts), [session-socket.ts](file:///d:/CALLai-Project/frontend/src/services/session-socket.ts), [useVoiceConversation.ts](file:///d:/CALLai-Project/frontend/src/hooks/useVoiceConversation.ts)):**
  - Added `PcmPlayback.whenDrained()` and `PcmStreamingManager.stopMicrophoneCapture()` so `conversation.ending` / `conversation.end_requested` stops microphone tracks immediately while waiting for scheduled goodbye audio to finish before sending `audio.stop` and surfacing actual save status (`"Call saved. CallSathi confirmed and ended the call."` or explicit failure feedback). Manual **End conversation** remains active (`user_end`).
- **Restrained Frontend Console & Inbox Redesign ([globals.css](file:///d:/CALLai-Project/frontend/src/app/globals.css), [app-shell.tsx](file:///d:/CALLai-Project/frontend/src/components/app-shell.tsx), [live-conversation-stage.tsx](file:///d:/CALLai-Project/frontend/src/components/live-conversation-stage.tsx), [voice-home-view.tsx](file:///d:/CALLai-Project/frontend/src/components/voice-home-view.tsx), [calls-list-view.tsx](file:///d:/CALLai-Project/frontend/src/components/calls-list-view.tsx), [call-detail-view.tsx](file:///d:/CALLai-Project/frontend/src/components/call-detail-view.tsx)):**
  - Replaced the animated orb with a clear, restrained conversation stage showing receptionist role, microphone state, live duration, prominent action control, explicit save/error banner, recent calls strip, scan-friendly `/calls` rows, clean `/calls/[callId]` transcript/summary/WAV players, and secondary collapsible diagnostics with `reducedMotion="user"`.
  - Extended [test-ai-offline.ts](file:///d:/CALLai-Project/backend/src/scripts/test-ai-offline.ts), [test-saved-conversations.ts](file:///d:/CALLai-Project/backend/src/scripts/test-saved-conversations.ts), [test-pcm-streaming.mjs](file:///d:/CALLai-Project/frontend/src/scripts/test-pcm-streaming.mjs), and [test-browser-integration.mjs](file:///d:/CALLai-Project/frontend/src/scripts/test-browser-integration.mjs) with `end_call` coverage and desktop (`1280x800`) + mobile (`375x812`) screenshot inspection.

### Live Gemini Live + Chrome + MongoDB Acceptance Verification
Tested end-to-end through `http://localhost:5173` (Chrome CDP + AudioWorklet + 16 kHz resampler + `ws://localhost:4000/ws/session`) -> restarted backend on `4000` -> real Gemini Live API -> local MongoDB `callsathi` using spoken TTS WAV clips (`16 kHz` mono) and verified browser track stoppage (`readyState === 'ended'`) + REST API + direct MongoDB document/GridFS agreement:
1. **Unrelated Question + Manual End (`callId: 8bc2ea2a-9d21-4153-950e-7a9858c67193`):** Caller asked `"what is 2 + 2, and who built the Taj Mahal?"`. CallSathi declined to answer off-topic questions and asked who was calling and what message to leave; manual End stopped capture and saved `status: "completed"`, `endReason: "user_end"`, caller `586,880 B` / assistant `454,080 B` WAVs, transcript `available`, summary `complete`.
2. **Leave Message + End Prompt + Continue + Confirmed `end_call` (`callId: e3247a08-4a7f-4d81-ba32-63f247e21750`):** Caller gave name (`Rohan`) and office document pickup message -> paused `"That is all from my side."` -> CallSathi asked `"Aur kuch batana hai, ya main call end kar doon?"` -> caller continued `"Wait. Do not end yet... 981-122-3344 after 5:00 p.m."` -> CallSathi acknowledged and repeated details + confirmation prompt -> caller confirmed -> CallSathi said `"Theek hai, dhanyavaad, namaste!"` and triggered `end_call` -> Chrome stopped capture and saved `status: "completed"`, `endReason: "assistant_end"`, caller `1,847,040 B` / assistant `1,157,762 B` WAVs, transcript `available`, summary `complete`, verified live on `/calls/e3247a08-4a7f-4d81-ba32-63f247e21750`.
3. **Direct Hang-Up Request (`callId: 353ec5ae-1c77-457a-882c-da334a2dd2ea`):** Caller requested immediate hang-up (`"wrong number... hang up and end this call right now"`). CallSathi said goodbye and invoked `end_call` (`endReason: "assistant_end"`), browser stopped mic tracks cleanly, and MongoDB saved transcript + summary + dual WAVs.

### Final Verification Summary (Executed After All Code Edits)

| Check / Command | Directory | Exit Code | Result Summary |
| :--- | :--- | :---: | :--- |
| `npm.cmd --prefix backend run typecheck` | `backend/` | `0` | Passed (`tsc --noEmit`). |
| `npm.cmd --prefix backend run build` | `backend/` | `0` | Compiled CommonJS build in `backend/dist/`. |
| `npm.cmd --prefix backend run test:wav` | `backend/` | `0` | Passed 4/4 WAV validation & framing tests. |
| `npm.cmd --prefix backend run test:ai` | `backend/` | `0` | Passed 14/14 offline AI lifecycle & `end_call` tool config tests. |
| `npm.cmd --prefix backend run test:session` | `backend/` | `0` | Passed 23/23 WebSocket gateway & PCM frame tests. |
| `npm.cmd --prefix backend run test:calls` | `backend/` | `0` | Passed all 5 V3 + `assistant_end` MongoDB/GridFS persistence suites. |
| `npm.cmd --prefix frontend run typecheck` | `frontend/` | `0` | Passed (`next typegen && tsc --noEmit`). |
| `npm.cmd --prefix frontend run lint` | `frontend/` | `0` | Passed (`oxlint`: 0 errors, 27 warnings across 43 files). |
| `npm.cmd --prefix frontend run build` | `frontend/` | `0` | Built Next.js 16.5.1 Turbopack app (`/`, `/calls`, `/calls/[callId]`, `/icon.svg`). |
| `npm.cmd --prefix frontend run test:worklet` | `frontend/` | `0` | Passed 7/7 AudioWorklet processor tests. |
| `npm.cmd --prefix frontend run test:pcm` | `frontend/` | `0` | Passed 14/14 polyphase FIR resampler & PCM tests. |
| `npm.cmd --prefix frontend run test:lifecycle` | `frontend/` | `0` | Passed 7/7 PCM manager ownership & teardown tests. |
| `npm.cmd --prefix frontend run test:streaming` | `frontend/` | `0` | Passed `SessionSocketManager` & `PcmStreamingManager` suites including `1K` & `2G`. |
| `npm.cmd --prefix frontend run test:browser` | `frontend/` | `0` | Passed Headless Chrome CDP integration on Next.js + mock backend (live call, playback, interruption, AI `end_call`, DB failure warning, `/calls`, `/calls/[callId]` WAV `<audio>`, diagnostics, desktop `1280x800` & mobile `375x812` zero overflow, zero console errors). |

### Remaining Live Hardware Check
- Owner voice/speaker test on live physical microphone and speakers at `http://localhost:5173` (speaking trivia, message + continuation, confirmed goodbye, and direct hang-up to confirm audible quality with your hardware).

---

## 2026-12-10 — Milestone V4 Completed & Verified (Owner Confirmation, Live Mic Meter, Settings API & Call Management)

### Owner Verification & Test DB Cleanup
- Owner confirmed real live physical-microphone calls worked cleanly end-to-end and persisted accurately in MongoDB (`35cded52-7762-45fa-b0b5-139626d2543c` and `16fc8943-2aa8-4eb0-b3c2-4d6d76937634`).
- Cleaned the 6 prior synthetic TTS test call documents (and matching `call_transcript_entries` + GridFS `call_audio` WAV objects) from local MongoDB `callsathi` while preserving both owner-recorded calls.
- Updated `frontend/src/scripts/test-browser-integration.mjs` to launch Headless Chrome with `--mute-audio` so automated tests never emit audio to speakers.

### V4 Final Features Implemented
- **Owner & Persona Settings (`GET/PUT /api/settings` & `/settings`):**
  - Added `buildConfiguredOwnerContext()` and `OwnerReceptionistSettings` to [assistant-persona.ts](file:///d:/CALLai-Project/backend/src/config/assistant-persona.ts), preserving default persona/guardrail contracts while dynamically injecting explicitly saved `ownerName`, `ownerAvailability`, and `callbackNote` into live calls without inventing unconfigured details.
  - Added [settings-repository.ts](file:///d:/CALLai-Project/backend/src/services/settings/settings-repository.ts) (MongoDB `assistant_settings` collection + strict length/preset validation) and [settings.routes.ts](file:///d:/CALLai-Project/backend/src/routes/settings.routes.ts), mounted on `/api/settings` in [app.ts](file:///d:/CALLai-Project/backend/src/app.ts).
  - Updated [session-gateway.ts](file:///d:/CALLai-Project/backend/src/services/session/session-gateway.ts) and [gemini-live.service.ts](file:///d:/CALLai-Project/backend/src/services/ai/gemini-live.service.ts) to resolve saved settings and selected persona preset (`Everyday Hinglish` or `Hindi Classic`) per conversation with safe fallback to defaults.
  - Added [settings.ts](file:///d:/CALLai-Project/frontend/src/api/settings.ts), [settings-view.tsx](file:///d:/CALLai-Project/frontend/src/components/settings-view.tsx), `/settings` route, and header `Settings` tab in [app-shell.tsx](file:///d:/CALLai-Project/frontend/src/components/app-shell.tsx), reflected live on `/` (`VoiceHomeView`).
- **Live Voice Activity Indicator on `/`, Filter Bar on `/calls`, & Delete Call on `/calls/[callId]`:**
  - Added lightweight Int16 peak level subscription (`subscribeInputLevel`) in [pcm-streaming.ts](file:///d:/CALLai-Project/frontend/src/services/pcm-streaming.ts) & [useVoiceConversation.ts](file:///d:/CALLai-Project/frontend/src/hooks/useVoiceConversation.ts), driving a zero-rerender `scaleX` mic activity bar inside [live-conversation-stage.tsx](file:///d:/CALLai-Project/frontend/src/components/live-conversation-stage.tsx).
  - Added status filter pills (`All`, `Completed`, `Interrupted`, `Failed`) and text search input in [calls-list-view.tsx](file:///d:/CALLai-Project/frontend/src/components/calls-list-view.tsx).
  - Added `deleteCall()` in [call-repository.ts](file:///d:/CALLai-Project/backend/src/services/calls/call-repository.ts), `DELETE /api/calls/:callId` in [calls.routes.ts](file:///d:/CALLai-Project/backend/src/routes/calls.routes.ts), frontend `deleteCall()` in [calls.ts](file:///d:/CALLai-Project/frontend/src/api/calls.ts), and a two-step confirm delete button in [call-detail-view.tsx](file:///d:/CALLai-Project/frontend/src/components/call-detail-view.tsx).

### Final V4 Verification Summary (All Exit Code `0`)
| Check / Command | Directory | Exit Code | Result Summary |
| :--- | :--- | :---: | :--- |
| `npm.cmd --prefix backend run typecheck` | `backend/` | `0` | Passed (`tsc --noEmit`). |
| `npm.cmd --prefix backend run build` | `backend/` | `0` | Built CommonJS backend in `backend/dist/`. |
| `npm.cmd --prefix backend run test:wav` | `backend/` | `0` | Passed 4/4 WAV checks. |
| `npm.cmd --prefix backend run test:ai` | `backend/` | `0` | Passed 14/14 offline AI & `end_call` config checks. |
| `npm.cmd --prefix backend run test:session` | `backend/` | `0` | Passed 23/23 WebSocket gateway checks. |
| `npm.cmd --prefix backend run test:calls` | `backend/` | `0` | Passed all 6 V3/V4 MongoDB suites (including `/api/settings` validation, dynamic persona injection & `DELETE /api/calls/:callId`). |
| `npm.cmd --prefix frontend run typecheck` | `frontend/` | `0` | Passed (`next typegen && tsc --noEmit`). |
| `npm.cmd --prefix frontend run lint` | `frontend/` | `0` | Passed (`oxlint`: 0 errors, 27 warnings across 46 files). |
| `npm.cmd --prefix frontend run build` | `frontend/` | `0` | Built Next.js 16.5.1 Turbopack app (`/`, `/calls`, `/calls/[callId]`, `/settings`, `/icon.svg`). |
| `npm.cmd --prefix frontend run test:worklet` | `frontend/` | `0` | Passed 7/7 AudioWorklet checks. |
| `npm.cmd --prefix frontend run test:pcm` | `frontend/` | `0` | Passed 14/14 polyphase FIR PCM tests. |
| `npm.cmd --prefix frontend run test:lifecycle` | `frontend/` | `0` | Passed 7/7 lifecycle & ownership tests. |
| `npm.cmd --prefix frontend run test:streaming` | `frontend/` | `0` | Passed `SessionSocketManager` & `PcmStreamingManager` suites. |
| `npm.cmd --prefix frontend run test:browser` | `frontend/` | `0` | Passed Headless Chrome CDP integration (`--mute-audio`): `/`, live mic bar, `end_call`, `/calls` + filters, `/calls/[callId]` WAVs + delete, `/settings` persona & owner update, expanded diagnostics, desktop `1280x800` & mobile `375x812` screenshots & zero overflow, zero console errors. |

**Milestone V4 Status:** **VERIFIED & COMPLETE.** Ready for Milestone V5 (Real Mobile / Telephony Integration).

---

## 2026-12-10 — Roadmap Task Added: V4.1 Voice Consistency, Language Lock & Caller Handling Quality
- **Owner Live-Call Feedback:** During a live Hindi/Hinglish physical-mic test call, asking `"what is 2+2"` in English caused Gemini Live to flip completely into formal English instead of staying consistent in natural Hindi/Hinglish.
- **Root Diagnosis (Source Inspection):** `backend/src/config/assistant-persona.ts` includes `"Follow the caller's language preference and switch to English when requested"` alongside English-written `RECEPTIONIST_GUARDRAILS`, `CONFIGURED_OWNER_CONTEXT`, and `END_CALL_TOOL_GUIDANCE`, which pulls Gemini Live into English when it hears an English sentence.
- **Planned in [PLAN.md](file:///d:/CALLai-Project/docs/PLAN.md):** Added Milestone **V4.1 (`TODO`)** before Milestone V5 (`4.1.1` anti-language-flip & `/settings` language lock, `4.1.2` aligned tone/style across greetings, deflections & closing, `4.1.3` multi-turn caller handling QA across mixed-language & adversarial inputs). Awaits owner go-ahead before editing approved persona prompt text.

---

## 2026-12-10 — Pre-Call Present-Microphone Configuration & Redesigned Developer Diagnostics UI
- **Present-Only Microphone Discovery & Audio Constraints ([audio-constraints.ts](file:///d:/CALLai-Project/frontend/src/services/audio-constraints.ts), [useMicrophone.ts](file:///d:/CALLai-Project/frontend/src/hooks/useMicrophone.ts)):**
  - Automatically enumerates physically present `audioinput` devices on load and on browser `devicechange` events without requesting microphone permission prematurely; clears stale/unplugged device IDs back to available system default with a clear status notice; adds manual `Refresh connected microphones` and `Detect mic names` actions.
  - Validates selected devices via `verifyAudioInputPresent()` and applies consistent `echoCancellation`, `noiseSuppression`, and `autoGainControl` constraints (`buildAudioTrackConstraints()`) across [microphone.ts](file:///d:/CALLai-Project/frontend/src/services/microphone.ts), [raw-audio-worklet.ts](file:///d:/CALLai-Project/frontend/src/services/raw-audio-worklet.ts), [pcm-conversion.ts](file:///d:/CALLai-Project/frontend/src/services/pcm-conversion.ts), [pcm-streaming.ts](file:///d:/CALLai-Project/frontend/src/services/pcm-streaming.ts), and `useVoiceConversation.ts`, persisted in `localStorage`.
- **Shared Microphone Setup UI ([microphone-setup-controls.tsx](file:///d:/CALLai-Project/frontend/src/components/microphone-setup-controls.tsx)):**
  - Surfaced directly before **Start conversation** inside [live-conversation-stage.tsx](file:///d:/CALLai-Project/frontend/src/components/live-conversation-stage.tsx) and in [settings-view.tsx](file:///d:/CALLai-Project/frontend/src/components/settings-view.tsx) (`/settings`), preventing device edits while a call or audio test is active.
- **Redesigned Developer Diagnostics Workbench ([diagnostics-workbench.tsx](file:///d:/CALLai-Project/frontend/src/components/diagnostics-workbench.tsx)):**
  - Rebuilt expanded diagnostics into a compact 2-column responsive bento grid (`lg:grid-cols-2`) with clean right-aligned tabular key-value rows (`MetricRow`), header device summary, and preserved `< 0.5px` layout stability.
- **Verification (All Exit Code `0`):**
  - `npm.cmd --prefix frontend run typecheck` (`0`), `lint` (`0`, 0 errors / 28 warnings across 48 files), `build` (`0`), `test:worklet` (`0`), `test:pcm` (`0`), `test:lifecycle` (`0`), `test:streaming` (`0`), `test:browser` (`0`, extended Step `5b` testing present-device switching, unplugged `devicechange` fallback, and pre-call Echo/Noise/AGC settings; desktop `1280x800` & mobile `375x812` screenshots of `/`, `/settings`, and expanded diagnostics inspected cleanly).


---

## 2026-12-11 — CuraAI clinic application

Read the full product blueprint first, actual git status, applicable frontend AGENTS guidance and installed Next guides, and the existing frontend/backend/voice/tests. Preserved prior modified/untracked workspace and personal-call history; no commit, database migration or reset.

### Implementation
- CuraAI clinic branding, warm neutral/navy/teal patient design, separate staff navigation, illustrated fictional doctor profiles, home/clinic/privacy.
- Contact-code verification, credentialed staff roles, explicit patient/caregiver grants, server ownership and clinic scope.
- Single Mongo compare-and-set clinic ledger commits schedules, appointments, reviews, immutable retry receipts and workflow events atomically on standalone MongoDB. Manual, AI-assisted, reception and walk-in use one availability service.
- Shared draft/version/field provenance, editable intake tags, review-bound confirmation, original-preserving reschedule/cancel and retry recovery.
- Clinic Gemini voice branch reuses existing transport/PCM and provider lifecycle, with no recorders/full transcript/personal-call persistence. Manual edits fence old provider generations; typed fallback is explicitly rule based. Reviewed spoken challenge is distinct from tentative okay.
- Patient portal/visit detail, visit-linked scheduling/billing/records/complaint/clinical requests, public/private notes, assignment/reopen and clinical attempt/outcome states.
- Today, day/week calendar/detail drawer/search, patient history, Doctor’s Day, settings and record-backed analytics/drilldowns.

### Verification and environment
Backend/frontend builds/type checks and original offline voice suites passed. Original saved-call Mongo suite initially failed on C: due to insufficient disk space (<500 MiB minimum). No original records/files were deleted; an isolated MongoDB on D:27018 passed legacy saved-call and new clinic Mongo tests.

Existing browser voice regression passed after relocating its console navigation to /dev/voice. New custom CDP clinic journeys passed desktop 1440px/mobile390px: voice simulation→slot→typed correction→verification→saved reference, patient request/portal, reception booking/calendar and analytics record drill-down. Focused HTTP/service/voice/extended suites passed concurrency (including partial overlaps), lost-response/key mismatch, stale review/proposal, failed reschedule, retries after later cancellation, access boundaries/private updates/callback attempts, and exact simulated spoken confirmation versus tentative okay.

Live Gemini clinic checks used fictional text input and real reply audio/tools. After server-side relative-date correction, Friday resolved to 2026-12-18 with an editable Knee / leg tag; no booking was created. This is not evidence of physical-microphone naturalness or live spoken confirmation quality.

### Remaining limitations
See CURAAI_IMPLEMENTATION.md: bounded 8 MiB one-clinic storage, production verification/staff provisioning/TLS, physical mic/spoken challenge QA and clinic approval. Payments/reminders/attachments/multi-branch remain later scope. Fictional demo data is explicitly marked. No deployment or commit was performed.


### Final acceptance pass
- Final backend/frontend type checks and builds passed after server-enforced immediate-help pause and privacy-safe mutation serializers.
- Exact simulated spoken challenge confirms only the reviewed snapshot; generic okay does not. Patient edits/reconnect invalidate pending spoken/AI generations.
- Final clinic browser run passed with saved reference CA-4A14ADEE, reception booking/calendar, visit-linked help/portal and analytics record drilldown; desktop1440/mobile390 screenshots reviewed. Mobile booking now has a persistent primary-action bar; text encoding was corrected.
- Final preserved browser regression passed (all legacy voice/playback/interruption/save/diagnostics checks), AI14/gateway23 and WAV4 suites passed. Frontend lint exits 0 with warnings (legacy and new React effect/dependency warnings); warnings are not claimed as resolved.
- Added database retry reset, explicit contact/session rotation, checked reception grants, restricted analytics and public/private record serializers. Clinic state stores no raw audio or full transcript.
- A separate MCP screenshot request timed out; the custom CDP screenshots and browser journeys succeeded. No commit/push/deployment and no deletion of original data.

## 2026-12-12 — Natural appointment and separate service-ticket conversations

### Changes
- Added a conversational Gemini Live mode instead of using the guided script reader for the public assistant. The model answers clinic questions, accepts details in any order, and calls scoped server tools for patient selection, optional age/note, doctor choice, real slots, review and confirmation.
- Server-owned review tokens require completed reply audio, matching browser playback acknowledgement, a current revision and a separate explicit confirmation. Tentative acknowledgements, conditional confirmations, stale edits and unavailable exact slots do not book. Patient changes clear earlier intake; note-sharing is never implicit.
- Added a separate service/ticket conversation on `/help`: empathetic dissatisfaction intake, explicit complaint/billing/scheduling/records/clinical routing, optional outcome/amount/visit reference, reviewed submission and public ticket lookup. Its ephemeral request anchor does not replace the current appointment draft. No raw audio/full transcript persistence was added.
- Redesigned the conversation panel with a microphone-reactive orb, real listening/working/speaking states, collected-choice chips, separate flow navigation and editable controls. Voice is first at 390px; the start button is visible without the old manual-booking action bar.
- Added `test:clinic:conversation` and `ai:clinic:conversation`; extended the explicitly simulated browser fixture and updated legacy browser selectors.

### Verification
- Backend build/typecheck, frontend typecheck, clinic core/voice/HTTP/extended suites, new conversation suite, worklet and PCM lifecycle suites passed. Frontend lint exits 0 with existing warnings; it is not warning-free.
- Real Gemini Live synthetic-memory smoke passed: 499680 reply-audio bytes, fictional patient selected, age 30 recorded, Dr. Meera Shah and a genuine earliest slot selected, spoken review produced, no appointment saved without confirmation. This does not establish physical-microphone naturalness.
- Direct browser interaction against an isolated simulated provider collected name/age/doctor/earliest slot together and saved via typed confirmation; a support audio/tool session submitted an explicitly reviewed complaint ticket. Desktop and 390px screenshots were inspected; no horizontal overflow and voice-first ordering were checked.
- One longer microphone/browser run hit the existing bounded AudioWorklet buffer-overrun safeguard; choices survived and typed fallback worked. Sustained physical-mic QA remains needed.
- The complete `test:curaai` automation attempt failed with `Chrome did not respond to Runtime.evaluate` after the desktop home check. This full suite is not claimed as passing in this change.
- Existing live backend `/api/clinic/config` returns `CLINIC_UNAVAILABLE` (storage unavailable). Real-provider smoke deliberately used isolated in-memory state; no database repair/reset or existing-record deletion was performed.
- No commit, push or deployment. Existing modified/untracked work was preserved.
- Final follow-up: cross-channel voice/manual ticket retries use the same canonical submission key; stale request revisions cannot replace manual edits. Added bounded conversational speech timeout and immediate-help detection independent of the model choosing a tool. Focused conversation tests and both typechecks passed after these safeguards.
