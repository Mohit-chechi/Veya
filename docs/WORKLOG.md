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
