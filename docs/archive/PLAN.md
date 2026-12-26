# CuraAI roadmap

The current product is CuraAI. [CURAAI_BLUEPRINT.md](CURAAI_BLUEPRINT.md) is the brief; [CURAAI_IMPLEMENTATION.md](CURAAI_IMPLEMENTATION.md) gives setup, evidence and pilot limits. The legacy roadmap follows unchanged.

| Phase | Current evidence |
| --- | --- |
| 1 — Clinic/manual/reception | Implemented; browser manual verification/save and reception calendar/booking passed. Mongo contention/retry and ownership tests passed. |
| 2 — Voice/screen | Implemented; simulated voice→click→type→verified save passed. Live Gemini tool/audio check passed. Physical microphone and exact spoken challenge need live-device pilot QA. |
| 3 — Portal/help/clinical | Implemented; portal/request browser journey, role/private-note/callback/reopen and failed reschedule tests passed. |
| 4 — Analytics/polish | Implemented; record-backed filters/drilldowns and desktop/mobile checks passed. Final checks and documented bounded-storage/pilot limitations apply. |

## Preserved CallSathi roadmap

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
| **V2** | Browser voice conversation | **VERIFIED** | Owner confirmed physical microphone and speaker conversation worked end-to-end with Gemini Live replies. Capture, playback, interruption, and streaming controls also verified in automated suites. |
| **V3** | Saved conversations | **VERIFIED** | Official MongoDB Node.js driver persistence (`calls`, `call_transcript_entries`, and GridFS `call_audio` WAV tracks), idempotent call lifecycle, input/output transcription, post-call Gemini summary, V4 Read APIs (`GET /api/calls*`), and browser `conversation.finalized` handshake all implemented and verified via `npm run test:calls` and a live Gemini + MongoDB backend-restart verification. |
| **V4** | Personal dashboard | **VERIFIED** | Migrated `frontend/` to Next.js 16 App Router (`/` live call + live caller mic activity bar + owner summary + collapsed diagnostics, `/calls` filterable/searchable history inbox, `/calls/[callId]` summary + transcript + dual WAV `<audio>` playback + safe two-step delete via `DELETE /api/calls/:callId`, and `/settings` persona/owner profile persistence via `GET/PUT /api/settings`). Owner verified real physical mic + speaker conversation and call persistence in MongoDB; all backend/frontend builds, offline suites, MongoDB integration (`test:calls`), and muted Headless Chrome CDP integration tests passed. |
| **V4.1** | Voice consistency & caller handling | **TODO** | Keep speaking language, tone, and conversational style strictly consistent across every caller input (prevent flipping to full English on mixed English questions like `"what is 2+2"`), rewrite English-heavy prompt guardrails into aligned Hinglish, add language-lock option if needed, and verify quality caller answers across adversarial multi-turn scenarios before V5. |
| **V5** | Real mobile calls and Android companion | **TODO** | Forward the owner's existing Jio number to CallSathi, answer with Gemini Live, and send live call updates to Android. Selective forwarding depends on a real Jio test. |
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

## Milestone V2: Browser Voice Conversation Checkpoints

Current focus: Establishing interactive browser voice communication with CallSathi.

| Checkpoint | Scope | Status | Notes & Verification State |
| :--- | :--- | :--- | :--- |
| **2.1 Minimal browser interface** | Single-page UI with React, Vite (strict port 5173), TypeScript, backend health indicator (`GET /api/health`), retry button, and active persona card. | **VERIFIED** | Scaffolding in `frontend/`. Verified with automated CDP browser tests (`npm run test:browser`): page load, CORS origin enforcement (`http://localhost:5173`), button disabled state, mobile viewport fit (375x812), and offline/retry recovery. Offline tests and typecheck passing. |
| **2.2 Browser microphone capture & input level meter** | Local audio-only capture (`navigator.mediaDevices.getUserMedia`), non-blocking Web Audio RMS metering (~22 Hz) via AnalyserNode, error mapping, cancellation guards, and safe teardown. | **VERIFIED** | Owner confirmed microphone UI works correctly after layout fix. Real hardware microphone operation, layout stability (zero shaking), and Stop/restart behavior confirmed verified. |
| **2.3 Browser-to-backend WebSocket connection test** | WebSocket gateway on `/ws/session` using `ws`, strict Origin enforcement (`FRONTEND_ORIGIN`), dev-only restriction, versioned JSON handshake (`session.ready`), application ping/pong RTT measurement, rate limiting, and bounded shutdown. | **IMPLEMENTED** | Gateway attached to existing HTTP server. All 12 offline tests in `npm run test:session` and extended browser CDP tests passed (connection, handshake, ping/pong, disconnect/reconnect, cancel-while-pending, rate limit, binary rejection, and graceful shutdown). Owner manual connection test pending. |
| **2.4A Local AudioWorklet raw sample capture** | Local AudioWorklet Float32 capture at AudioContext sample rate, 2048-frame mono block batching, zero-allocation pre-allocated 8-buffer pool (64 KiB), MessagePort ArrayBuffer transfers and recycling, overrun backpressure detection, silent GainNode(0.0) destination clocking, and mutual exclusion with standalone mic test. | **IMPLEMENTED** | Automated synthetic worklet unit tests (`npm run test:worklet`) and CDP browser integration tests (`npm run test:browser`) passed 100%: worklet module loading, 2048-frame mono batching, multi-channel averaging, variable render quanta, zero-allocation buffer recycling, overrun halt, mutual exclusion with mic test, and layout stability (< 0.5px deviation). Owner manual test pending. |
| **2.4B Streaming conversion to mono 16-bit PCM** | Resample Float32 audio to 16000 Hz using linear-phase Blackman-windowed sinc polyphase FIR filter with exact rational arithmetic, clip to [-1, 1], quantize to signed 16-bit little-endian PCM, batch into 20 ms (640-byte) chunks, and enforce 3-way mutual exclusion. | **IMPLEMENTED** | Automated offline test suite (`npm run test:pcm` 14/14 tests) passed: quantization, LE byte order, clipping, non-finite rejection, 16k/44.1k/48k/96k conversion, single-block vs irregular chunk equivalence, 0.00% drift, 44.1 kHz phase wrap reference accuracy, idempotent finish, and > 40 dB alias suppression (> 75 dB above 11 kHz). Lifecycle test suite (`npm run test:lifecycle` 7/7 tests) passed: cancellation, track teardown, context closure, overlapping attempts, metrics preservation, and abort tail discard. CDP browser test passed. Owner manual test pending. |
| **2.4C WebSocket PCM audio streaming** | Stream prepared 20 ms mono PCM chunks over existing WebSocket session gateway (`/ws/session`) with flow control and backend frame validation. Sub-phases: V2C4C1 (Backend PCM Ingestion Gateway) & V2C4C2 (Browser-to-Backend PCM Streaming). | **IMPLEMENTED** | V2C4C1 (backend frame validation, audio.start/ready/stop/stopped, per-connection rolling rate limiting, terminal partial chunk handling) verified with 23/23 tests in `npm run test:session`. V2C4C2 (browser SessionSocketManager audio methods, PcmStreamingManager, onChunk consumer, client transmitted vs server confirmed metrics, 4-way mutual exclusion, zero buffer retention) verified with `npm run test:streaming` and 21/21 Headless Chrome tests in `npm run test:browser`. Manual owner tests remain deferred. |
| **2.4D Backend audio bridge to Gemini Live** | Forward validated browser PCM to a Gemini Live session and relay reply audio and interruption events. | **VERIFIED** | A live run with `gemini-3.8-live` sent 309 chunks through `/ws/session` and received 311,040 reply bytes. |
| **2.5 Browser audio playback of receptionist speech** | Play 24 kHz PCM replies and clear playback on interruption. | **VERIFIED** | Headless Chrome verified **Start conversation**, reply playback, interruption, and **End conversation** using a simulated provider; owner confirmed physical microphone and speaker conversation works cleanly. |

---

## Milestone V3: Saved Conversations Checkpoints

Current focus: Persisting each browser conversation cleanly in MongoDB and exposing read APIs for V4's dashboard.

| Checkpoint | Scope | Status | Notes & Verification State |
| :--- | :--- | :--- | :--- |
| **3.1 MongoDB connection & `calls` schema** | Reusable singleton `MongoClient` (`mongodb`), lazy config validation (`MONGODB_URI`, `MONGODB_DB_NAME`), unique `callId` and newest-first indexes, graceful shutdown cleanup. | **VERIFIED** | Verified lazy validation and singleton/close lifecycle in `npm run test:calls`. |
| **3.2 Idempotent call lifecycle & browser handshake** | Create active call record before `audio.ready` (returning `callId`), finalize via one idempotent path on `user_end`, `browser_disconnect`, `provider_error`, and `server_shutdown`, and wait for `conversation.finalized` before browser closes socket. | **VERIFIED** | Verified all 4 termination paths, duplicate `audio.stop` safety, and DB-failure visibility (`saved: false`, never falsely showing "Call saved") across `test:calls` and `test:streaming`. |
| **3.3 Input & output audio transcription** | Enable `inputAudioTranscription` and `outputAudioTranscription` in Gemini Live conversations; accumulate per-turn utterances into `call_transcript_entries` keyed by `callId` with `arrivalOrder` and relative `timestampMs`. | **VERIFIED** | Verified multi-part `serverContent`, partial/unavailable states, and live Gemini Hindi/English transcription capture. |
| **3.4 Separate 16k/24k WAV tracks in GridFS** | Write caller (16 kHz) and assistant (24 kHz) PCM incrementally to call-owned temp files via bounded async queues, build canonical RIFF/WAVE headers via streaming `wav.ts` helper, upload to GridFS, and clean up temp files. | **VERIFIED** | Verified valid WAV headers/durations via `parseWavHeader`, temp cleanup, and upload/disk failure isolation without breaking calls. |
| **3.5 Post-call summary & V4 Read APIs** | Generate concise post-call summary asynchronously after call close (`gemini-3.1-flash-lite-preview`), and serve newest-first paginated calls, details, transcripts, and streamed WAV audio under `GET /api/calls*`. | **VERIFIED** | Verified summary completion/failure/unavailable paths, cursor pagination, 400/404 validation, and post-backend-restart retrieval on a real Gemini Live call. |

---

## Milestone V4.1: Voice Consistency, Language Lock & Caller Response Quality (Pre-V5)

Owner observation (live call): While talking in Hindi/Hinglish, asking an English question such as `"what is 2+2"` caused CallSathi to switch completely into English and change tone (`"I'm sorry, I am an AI..."`) instead of responding consistently in natural Hindi/Hinglish.

| Task ID | Scope | Status | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **4.1.1 Language consistency & anti-flip guardrails** | Prevent CallSathi from flipping to full English when callers mix English words, numbers, or short English questions like `"what is 2+2"`; switch languages only on an explicit caller request (or obey an explicit language-lock setting in `/settings`). | **TODO** | Asking `"what is 2+2"` or mixing English terms mid-call keeps CallSathi replying consistently in everyday Hindi/Hinglish unless English is explicitly requested. |
| **4.1.2 Unified tone, pacing & prompt alignment** | Rewrite English-heavy guardrail/tool/context blocks (`assistant-persona.ts`) to stay aligned with the active persona's voice, warmth, feminine/classic grammar, short-sentence cadence, and polite conversational style across greetings, refusals, confirmations, and closing. | **TODO** | No sudden shift to formal textbook English phrasing during off-topic deflections, owner status answers, or ending prompts. |
| **4.1.3 Thorough caller handling & adversarial QA** | Ensure CallSathi handles legitimate caller queries accurately from `/settings` owner info, caller corrections/interruptions, rude or off-topic callers, and multi-turn detail confirmations cleanly; test with live Hindi/Hinglish + English-phrase calls before starting V5. | **TODO** | Multi-turn live QA passes across: mixed English trivia (`"what is 2+2"`), message + callback correction, pushback/rude caller, owner info inquiry, and `end_call` confirmation without language drift. |

---

## Milestone V5: Jio Call Forwarding and Android Companion

The owner keeps their personal Jio number. A caller dials it, Jio forwards the call to a programmable Indian number, and the provider streams audio to CallSathi. The Android app shows why the caller called and saves the conversation in the same inbox used by the web dashboard. The provider handles the telephone audio. The Android app handles setup, screening where supported, and notifications. This lets the assistant take forwarded calls even when the app is closed, as long as the provider and backend are available.

**Demo scope.** One owner, one Jio SIM, one verified forwarding destination, inbound calls in Hindi/Hinglish, and no fallback conversation or transfer on AI failure. Run the all-calls test first, then the unanswered-calls test. A contact filter, decline-to-AI, and joining an active call are separate checks. Use consenting test callers and scripted messages for the initial pilot.

### 5.0 Prove the route before buying anything

1. Use the owner's Jio Android, a spare Indian number the owner controls, and a second caller. In MyJio, open **Profile → Mobile Settings → Service Settings → Call Forwarding → Voice**. Check existing forwarding settings first so they can be restored.
2. Forward **all calls** to the spare number. Call the usual Jio number, verify only the destination answers, and record whether it sees the original caller ID.
3. Turn off all-calls forwarding and enable **no answer**. Test answering on the Jio handset and, on the next call, letting it ring until the spare number picks up. Record the ring time and whether caller ID survives.
4. For the selective-routing experiment, test **when busy** separately from **no answer**. Compare a manual decline while idle, a call while already busy, and (after 5.4) a screening service rejection of one test number. Keep call waiting behavior in the test notes. Log the actual result for each case, including disconnects and voicemail. Repeat relevant cases with the screen locked and with at least two caller networks if available. Restore the previous settings after the test.
5. Evaluate Exotel Voicebot first. Before paying, confirm the account can receive a forwarded Jio call on the offered number, enable two-way AgentStream, close the actual phone call from the call flow, and show the original caller ID when available. Ask about trial PINs, KYC, channel limits, and total cost. Set a spend limit if the provider supports one. Choose a different Indian provider only if it passes the same checks. A spare SIM can prove forwarding but cannot send audio to the backend by itself.

**Exit condition.** All-calls and no-answer forwarding work from another handset. Record decline and screening rejection separately. While provisioning is pending, run the rest of the build against a simulated provider. A simulated call is valid for the college demo if it is labeled as a simulation. It is not evidence that Jio forwarding or live cellular audio works.

[Jio activation](https://www.jio.com/help/faq/mobile/services/hd-voice/how-can-i-activate-call-forwarding-service/) · [Jio forwarding modes](https://www.jio.com/help/faq/mobile/services/hd-voice/what-are-different-types-of-call-forwarding/) · [Jio deactivation](https://www.jio.com/help/faq/mobile/services/hd-voice/how-can-i-deactivate-call-forwarding-service/) · [Exotel inbound Voicebot setup](https://developer.exotel.com/docs/getting-started/quickstart-voice-bot#3-inbound-people-call-your-number-and-reach-the-bot) · [Exotel trial limits](https://docs.exotel.com/business-phone-system/create-a-trial-account?hl=en-IN) · [Exotel pricing](https://exotel.com/pricing/business-phone-system/)

### 5.1 Share the conversation engine with the browser

- Extract the smallest reusable part of `backend/src/services/session/session-gateway.ts` that owns Gemini startup, owner settings, conversation state, transcript collection, recording, summary, and idempotent finalization. Give each transport methods for sending audio, clearing playback, waiting for playback to finish, and ending the call. Keep browser diagnostics and its wire protocol in the existing browser gateway. Verify the existing browser and persistence suites before and after extraction.
- Start one Gemini Live session per accepted phone call. When ready, greet the caller proactively, identify CallSathi as an AI assistant, ask the purpose of the call, and collect a message and callback details when relevant. Use the existing receptionist instructions and settings. Run the V4.1 Hinglish cases before the live demo so a brief English phrase cannot silently change the chosen language.
- Add backward-compatible phone metadata to the existing call record, including source, provider call ID, and caller ID when provided. Use the provider call ID together with the provider account as the duplicate key for phone calls. Treat old records with no source as browser calls. Keep caller phone numbers out of routine logs. Store the minimum needed for the call inbox and owner callback.

**Exit condition.** Browser start, interruption, confirmed ending, and save behavior still pass. A fake phone transport can complete a conversation and save one record with the correct end reason.

### 5.2 Build and secure the phone adapter

1. Add a dedicated provider entry point, for example `/ws/telephony/exotel`. Start it disabled until configured. For Exotel Voicebot, use documented WSS Basic authentication with a dedicated random secret, verify it before accepting the socket, then validate the expected provider account, destination, and stream identifiers. Authenticate any callback separately using the provider's supported mechanism. Pass only the provider routes and owner-authenticated mobile endpoints through the public proxy. Keep development browser routes, diagnostics, and unauthenticated call and settings endpoints private. CORS and UUIDs are not access control.
2. Configure and verify 16 kHz mono PCM from Exotel where available. Validate the actual format from `start`; retain support for 8 kHz only if the pilot needs it and its resampling is tested. Convert Gemini's 24 kHz PCM to the negotiated provider rate using a streaming resampler. Carry partial frames across chunks, obey provider payload sizes, cap queues, and prioritize current conversation audio over replaying a long backlog. Measure call start to audible greeting and caller pause to first reply on real calls.
3. On caller interruption, clear local queued audio and send the provider's playback-clear command. On confirmed `end_call` or explicit hang-up request, wait for the goodbye to finish, use the final playback acknowledgement where supported, and end the actual call. An acknowledgement for audio discarded by a clear is not proof it played. Set a bounded wait for missing acknowledgements. For Voicebot, configure the applet's exit to end the call and verify this behavior in the provider account.
4. Caller hang-up, stream loss, Gemini error, timeout, and shutdown converge on one finalization path. Apply independent startup, inactivity, and maximum-duration deadlines. Release an already-connected call promptly when the AI fails, without apology, transfer, or fallback assistant. Persist a failed call or partial data when possible. A recording, summary, or database write failure must not keep the phone connected or appear as a successful save. Start the pilot with one concurrent AI call and document provider-side behavior when the backend is unavailable.
5. Default pilot audio recording to off. Expose an owner opt-in for scripted tests. Explain that an AI will process the call and tell test callers what will be saved before they share a message. Keep transcripts and summaries behind owner authorization. Test with invented personal details when using an AI free tier. Store credentials on the server, not in the APK. Verify that a call with audio recording disabled creates no temporary recording or GridFS audio object.

**Exit condition.** A real phone can dial the provider number directly, exchange two-way audio, interrupt the assistant, hear its complete goodbye, and disconnect. Duplicate provider events create one call record. Failures end the call without a silent open line. Only then point the main Jio SIM at the provider number.

[Exotel media protocol](https://developer.exotel.com/docs/agentstream/websocket-protocol) · [Exotel authentication and applet behavior](https://support.exotel.com/support/solutions/articles/3000108630-working-with-the-stream-and-voicebot-applet) · [Gemini free tier data use](https://aistudio.google.com/docs/pricing#gemini-3.8-live)

### 5.3 Build the Android companion

- Add an `android/` Kotlin and Jetpack Compose project. Build three screens first: **Setup**, **Inbox**, and **Call details**. Setup shows the linked account and tested forwarding mode, with MyJio setup and rollback instructions. Show “Verified” only after a test call reaches the backend. An in-app preference does not change the carrier setting.
- Keep the pilot single-owner. Pair the APK to the backend with an expiring one-time credential generated by the owner, exchange it over HTTPS, and store the revocable device session with Android Keystore-backed storage. Have the backend check the owner session for every list, detail, transcript, playback, or live request. Use the existing call store and settings rather than duplicating them in the Android app.
- When CallSathi has heard the caller's reason, save a short caller-purpose preview based on completed transcript text. Leave it blank if unclear. Send an FCM notification with an opaque call ID and generic lock-screen text. Fetch the preview and a sequenced transcript from an authenticated API after the owner opens the app. Reopen and refresh from the latest saved sequence after network loss. Deduplicate notifications and let the inbox work when push is denied or delayed. Use authenticated short polling while call details are open for the first build.
- Show active, ended, failed, and summary-pending states. After the call, show the saved summary and transcript, with audio playback only for recorded calls. Keep the browser dashboard as a second view of the same records.

**Exit condition.** A real forwarded call on a locked Android phone produces an alert, a tap opens the right call, the owner can see the reason and transcript, and the summary remains available after relaunch. The call works with the app closed and the inbox still works with notification permission off.

[FCM Android setup](https://firebase.google.com/docs/cloud-messaging/android/get-started) · [FCM message privacy](https://firebase.google.com/docs/cloud-messaging/encryption)

### 5.4 Test selective screening and decide what ships

- Add a lab mode using `ROLE_CALL_SCREENING` and `CallScreeningService`. Start in allow-only mode. Compare one saved caller, one allowlisted test caller outside contacts, one ordinary unsaved caller, and a withheld caller. For the designated test number only, test Android's reject response against the spare forwarding destination before testing it against CallSathi. Respond locally well within Android's five-second deadline. Default to allowing the call when the service is disabled, the policy does not match, or the routing setup is unverified. Avoid requesting contacts permission for unknown-only screening. Withheld or unavailable caller IDs are not delivered to this API.
- Ship the **screen unknown callers** option only if the exact Jio and Android setup repeatedly forwards the rejected test call without dropping it. Check whether busy forwarding also affects saved contacts when the owner is already on a call, and disclose that behavior in setup. If rejection disconnects the caller, leave the option disabled and ship the verified all-calls and no-answer modes. Do not combine all-calls forwarding with the promise that saved contacts will ring normally.
- Keep **Join call** as a later enhancement. Prototype a protected WebRTC or provider bridge into the already active call. The backend must stop the AI speaking when the owner joins, and the forwarding destination must not dial the same diverted Jio number back into the flow.

**Exit condition.** Record which cases actually route on the test SIM and expose only those that pass. Loss of the Android screening role restores normal Android screening behavior, but existing Jio forwarding stays active until the owner changes it in MyJio.

[Android screening timing and caller eligibility](https://developer.android.com/reference/android/telecom/CallScreeningService) · [Android rejection behavior](https://developer.android.com/reference/android/telecom/CallScreeningService.CallResponse.Builder) · [Equal AI Android setup](https://www.myequal.ai/faqs/android/assistant-setup/)

### 5.5 Final demo and test order

| Order | Test | Evidence |
| :--- | :--- | :--- |
| 1 | Simulated provider and browser regression | Backend AI, gateway, and saved-call suites pass. Provider fixtures cover invalid authentication, bad frames, duplicate stop, interruption, lost playback acknowledgement, and AI outage. Browser calls still save. |
| 2 | Direct dial to provider destination | A second handset hears and speaks to CallSathi. The backend observes the provider format and confirms actual hang-up. |
| 3 | Jio forward all | Calling the existing Jio number starts exactly one AI call. The app shows caller purpose and the resulting summary. |
| 4 | Jio no answer | A call picked up by the owner stays with the owner. A separate unanswered call reaches the AI. |
| 5 | Decline, busy, and selective screening | Document the real result for each. Leave unverified modes disabled. |
| 6 | Failure and rollback | Simulate AI outage and show the call ends promptly. Turn off forwarding in MyJio and demonstrate that calls ring normally again. |

V5 is verified once rows 1–4 and 6 pass on the owner's Jio line and the Android inbox shows a real forwarded call. Record simulator and real-call results separately. Keep general signup, multiple owners, and public rollout in V6.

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

14. **Single-Page Browser Prototype Architecture, Strict Port 5173 & CORS Binding (V2C1)**
    - **Decision:**
      1. Scaffold frontend in `frontend/` using React 19, TypeScript, and Vite.
      2. Configure Vite with `server: { port: 5173, strictPort: true }` to bind strictly to port `5173`.
      3. Connect directly to `GET /api/health` with a 5-second `AbortController` timeout, payload validation, and request sequencing to prevent race conditions. Do not implement automatic polling or retries.
      4. Explicitly document that "Backend online" verifies HTTP reachability on port 4000 and does not verify Gemini Live API connectivity.
      5. Enforce CORS compatibility between `http://localhost:5173` (frontend) and `http://localhost:4000` (`backend/.env` `FRONTEND_ORIGIN`).
      6. Implement Headless Chrome DevTools Protocol (CDP) test script (`npm run test:browser`) for reliable end-to-end browser integration verification.
    - **Rationale:** Strict port binding prevents Vite from hopping to port 5174 when 5173 is occupied, avoiding CORS rejection from the backend. Disabling automatic retries/polling conserves resources and prevents network storms. Clear status disclaimers prevent false user expectations about AI connectivity.

15. **Browser Microphone Capture, Web Audio Analyser RMS Pipeline & Safe Resource Teardown (V2C2)**
    - **Decision:**
      1. Implement user-initiated audio capture via `navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false })`.
      2. Construct Web Audio API pipeline with `AudioContext`, `MediaStreamAudioSourceNode`, and `AnalyserNode` (fftSize 256) calculating RMS time-domain energy scaled to a relative [0, 1] meter. Update meter at ~22 Hz via throttled `requestAnimationFrame` to prevent excessive React renders.
      3. Strictly isolate audio: never connect microphone source or analyser to `audioContext.destination`. Audio stays local to the browser during the test with zero audible feedback and zero network transmission.
      4. Manage lifecycle via attempt tokens (`attemptSeq`), preventing concurrent permission requests, and immediately stopping any stream that returns after the user cancels or unmounts.
      5. Implement idempotent `cleanupOwnedResources()` invoked on Stop, unmount, `pagehide`, or partial setup failure to guarantee all tracks are stopped (`track.stop()`), nodes disconnected, and AudioContext closed.
      6. Provide categorized error messages based on standard `DOMException` names (`NotAllowedError`, `NotFoundError`, `NotReadableError`, `SecurityError`, etc.) with retry controls.
    - **Rationale:** Separating device-resource management (`MicrophoneManager`) from React rendering (`useMicrophone`) eliminates resource leaks across React StrictMode cycles and ensures immediate, safe track cleanup even when browser permission dialogs resolve late.

16. **Frontend UI Layout Stabilization, Dual-Rate Metering & Scrollbar Stability (V2C2)**
    - **Decision:**
      1. Decouple high-frequency audio analysis from developer diagnostics state emission. Run visual meter bar level updates at ~22 Hz (~45ms) via `onLevelChange`, while throttling developer diagnostics snapshot updates (RMS, peak amplitude, tick counter, formatted timestamp, observation) to ~3 Hz (~333ms) via `emitDiagnostics`.
      2. Stabilize all dimensional containers in CSS: assign `scrollbar-gutter: stable` to `html` to permanently prevent the 17px vertical scrollbar from triggering horizontal layout shifts; assign `min-height: 5rem` to `.diag-observation-callout` to reserve space across 1, 2, and 3-line message transitions; assign `contain: paint` and absolute positioning to `.meter-fill`; assign `min-width: 3.5rem` and `font-variant-numeric: tabular-nums` to `.meter-value`.
      3. Remove `transition: all` on buttons and UI components, replacing it with explicit visual transitions (`background-color`, `border-color`, `color`, `opacity`) to prevent inadvertent layout transition animations.
      4. Isolate React rendering via `React.memo` components (`InputMeter`, `DiagnosticsSection`) to prevent full-tree re-renders on high-speed audio ticks.
      5. Default the developer diagnostics panel to collapsed (`<details className="diagnostics-panel">`), ensuring both collapsed and expanded states are tested and verified with zero layout jitter (< 0.5px).
    - **Rationale:** Prevents UI shaking, flickering scrollbars, and DOM layout thrashing during live audio capture while preserving fluid visual feedback.

17. **Browser-to-Backend WebSocket Session Gateway, Origin Enforcement & JSON Control Protocol (V2C3)**
    - **Decision:**
      1. Mount a WebSocket server on `/ws/session` reusing the existing Node.js HTTP server via explicit `server.on('upgrade')` routing using the `ws` package (`noServer: true`). Do not open an additional port.
      2. Explicitly validate the `Origin` header during upgrade against `FRONTEND_ORIGIN` (`http://localhost:5173`), rejecting missing or mismatched origins with HTTP 403 Forbidden. Express CORS middleware does not protect WebSocket upgrades.
      3. Restrict the endpoint to development mode (`NODE_ENV === 'development'`). Origin checking is transport validation, not user authentication; the endpoint is disabled in production until authentication is introduced.
      4. Disable per-message compression (`perMessageDeflate: false`), enforce an 8 KiB maximum payload limit (`maxPayload: 8192`), and reject binary frames with close code 1003 (`Unsupported Data`).
      5. Adopt a simple versioned JSON protocol: upon acceptance, backend sends `session.ready` (protocolVersion 1, server-generated UUID `sessionId`). Browser can send `session.ping` (requestId 1-64 chars), and backend replies with matching `session.pong`.
      6. Enforce a sliding-window message-rate limit (30 messages per 10 seconds), closing offending sockets with code 1008.
      7. Implement server-side ping/pong heartbeats to prune dead sockets, and integrate bounded graceful shutdown (notifying clients with code 1001 and terminating lingering sockets after a 1.5s grace period) preserving the overall server shutdown budget.
      8. Build a dedicated React hook (`useSessionSocket`) with attempt sequencing, 5-second readiness timeout, 3-second ping timeout, and high-precision RTT measurement (`performance.now()`).
    - **Rationale:** Establishes a secure, verifiable browser-to-backend bidirectional transport foundation before introducing audio worklet streaming or live AI session bridging.

18. **AudioWorklet Local Float32 Capture, Zero-Allocation Buffer Pool & Overrun Backpressure Protection (V2C4A)**
    - **Decision:**
      1. Create an `AudioWorkletProcessor` (`public/worklets/audio-capture-processor.js`) running on the dedicated real-time audio thread in `AudioWorkletGlobalScope`.
      2. Serve the worklet file via Vite public assets at `${import.meta.env.BASE_URL}worklets/audio-capture-processor.js`, ensuring identical resolution in Vite development mode and production build distribution.
      3. Accumulate incoming Float32 samples across arbitrary render quantum lengths (does not assume 128 samples) into fixed 2048-frame mono blocks. Multi-channel inputs are averaged cleanly (`sum / channels`).
      4. Pre-allocate a bounded pool of 8 `Float32Array(2048)` buffers (64 KiB total memory, ~341ms headroom at 48kHz). In `process()`, zero console logging, zero promises, zero blocking, and zero allocations occur.
      5. Transfer completed blocks via `MessagePort.postMessage` transferring `ArrayBuffer` ownership (`[buffer]`).
      6. The main thread immediately recycles returned buffers back to the worklet pool via `{ type: 'return_buffer', buffer }`, maintaining zero-allocation steady-state capture without garbage collection pauses.
      7. Enforce an explicit memory bound: if the pre-allocated pool is exhausted due to main-thread processing delays (backpressure), the processor halts and posts an explicit `overrun` error message rather than growing unbounded memory.
      8. Maintain the silent destination path (`source -> worklet -> silentGain(0.0) -> destination`) to clock Web Audio frames without any audible speaker feedback.
      9. Enforce strict mutual exclusion in the UI and hooks between the standalone microphone test and raw audio capture test: starting one requires stopping the other first.
    - **Rationale:** AudioWorklet runs on the high-priority audio rendering thread. Allocating memory or triggering garbage collection causes audible stutter and buffer underruns. Fixed-size buffer pooling with ownership transfers and explicit overrun detection guarantees real-time safety, bounded memory usage, and predictable failure behavior.

19. **Rational Polyphase FIR Streaming Resampling & 16-bit Signed Little-Endian PCM Encoding (V2C4B)**
    - **Decision:**
      1. Target format confirmed from official Google Gemini Live API documentation: `16000 Hz, mono (1 channel), signed 16-bit little-endian linear PCM` (`audio/pcm;rate=16000`), transmitted as 20 ms frames (320 samples / 640 bytes).
      2. Support standard browser `AudioContext` rates: 48000 Hz, 44100 Hz, 96000 Hz, and 16000 Hz (pass-through). Explicitly reject all unsupported rates (e.g. 22050 Hz, 8000 Hz).
      3. Implement linear-phase Blackman-windowed sinc polyphase FIR filter with exact integer rational phase progression: $\text{step} / \text{den} = F_{in} / \gcd(F_{in}, 16000)$ ($3/1$ for 48k, $441/160$ for 44.1k, $6/1$ for 96k, $1/1$ for 16k). Phase advances in integer units of $1/\text{den}$, eliminating floating-point rounding errors and guaranteeing zero cumulative drift over continuous streaming. Filter tables pre-allocate $\text{phases} + 1$ rows ($0..64$) so that fractional interpolation at the upper phase wrap ($p_0 = 63, \alpha > 0$) transitions continuously toward tap $k + 1$ of phase 0 without boundary glitches.
      4. Filter cutoff is set to 7.0–7.2 kHz with transition band extending from 7.0 kHz to ~10.5 kHz; achieves $> 40\text{ dB}$ attenuation above 9.5 kHz and $> 75\text{ dB}$ stopband attenuation above 11 kHz (tested at 11 kHz: $-77.1\text{ dB}$ @ 48k, $-78.3\text{ dB}$ @ 44.1k). Filter group delay is 24 input samples ($0.5\text{ ms}$) at 48 kHz, 16 input samples ($15.992\text{ samples} \approx 0.36\text{ ms}$) at 44.1 kHz, 48 input samples ($0.5\text{ ms}$) at 96 kHz, and 0 delay at 16 kHz. Causal priming and flush delay is 15 input samples at 44.1 kHz (`Math.floor((taps - 1)/2)`), which yields an exact 16,000 output frames for 44,100 input frames.
      5. Symmetric quantization: clip finite Float32 samples to $[-1.0, 1.0]$, map `-1.0 -> -32768`, `+1.0 -> 32767`, `0.0 -> 0`, and write bytes in explicit little-endian order (`b0 = intVal & 0xff`, `b1 = (intVal >> 8) & 0xff`). Reject non-finite samples (`NaN`, `+/-Infinity`) with controlled error aborts.
      6. Fixed 20 ms chunking, tail policy & idempotent finish: emit exact 320-sample (640-byte) chunks. On normal user `stop()`, causal filter delay is flushed with zeros, remaining complete chunks are emitted, and any valid final partial chunk is emitted as a strictly frame-aligned slice ($2k$ bytes, $1 \le k < 320$). On error abort (overrun, conversion error, track disconnected), cancelled setup, or pagehide/unmount, pending tail is discarded without flushing. `finish()` is idempotent (repeated calls return `[]` without fabricating frames); `push()` after `finish()` throws an explicit error.
      7. Memory allocation behavior: In steady-state 2048-frame worklet streaming, retained memory is $\approx 25\text{ KiB}$ (filter table $\approx 16.25\text{ KiB}$, history $< 1\text{ KiB}$, and pending buffer $8\text{ KiB}$ capacity with $< 320$ floats pending between ticks); transient allocations are $\approx 18\text{ KiB}$ per tick. For public converter usage with larger arbitrary inputs, `pendingBuffer` and transient arrays scale dynamically with input block size. Output chunks have independent ownership (`new Uint8Array`).
      8. Attempt resource ownership in `PcmConversionManager`: Local attempt resources (`localRes`) track acquired `MediaStream`, `AudioContext`, nodes, and converter. Cancellation or failure at any await boundary (`getUserMedia`, `resume`, `addModule`) immediately terminates that attempt's stream tracks and closes its context, preventing resource leaks and ensuring old attempts cannot corrupt newer attempts.
      9. Session metrics retention & three-way mutual exclusion: Normal Stop preserves final session counters in the UI state; starting a new session resets metrics. Standalone Microphone test, Raw Audio Capture test, and PCM Audio Conversion test are strictly mutually exclusive.
    - **Rationale:** High-quality anti-alias filtering is essential before downsampling to prevent high-frequency aliasing distortion from contaminating the speech spectrum. Exact rational phase tracking guarantees bit-for-bit identical chunk output regardless of block boundaries, while explicit little-endian byte writes ensure cross-platform compatibility with Gemini's audio pipeline. Isolated per-attempt ownership prevents orphaned hardware tracks during cancellation and ensures predictable lifecycle behavior.

20. **Backend WebSocket Audio Ingestion & Frame Validation Gateway (V2C4C1)**
    - **Decision:**
      1. Extend the existing development-only `/ws/session` endpoint on the backend to receive, validate, count, and discard streaming PCM audio frames without Gemini Live bridging.
      2. Explicit stream handshake: Client must send JSON `audio.start` declaring exact format: 16000 Hz, mono (1 channel), 16-bit signed LE (`pcm_s16le`), 320 samples per chunk. Gateway validates every field and rejects unsupported formats with close code 1008 (`Unsupported audio format`). Gateway responds with `audio.ready` containing a unique server-generated `streamId`.
      3. Binary audio rules: Binary frames accepted only while stream is active. Standard frames must be exactly 640 bytes (20 ms, 320 samples).
      4. Terminal partial chunk rule: Accepts at most one final partial frame of even length 2–638 bytes (matching V2C4B `finish()` output). Rejects any subsequent frames after the terminal partial chunk (code 1008). Empty (0 B), odd-byte, or oversized (> 640 B) frames are strictly rejected (code 1008). Binary frames without active stream rejected with code 1003.
      5. Stream teardown & summary: `audio.stop` carries matching `streamId`, replies with `audio.stopped` containing `streamId`, `chunksReceived`, `sampleFrames`, `pcmBytes`, and exact non-rounded `durationMs` (`sampleFrames / 16`). Allows a fresh `audio.start` on the same connection.
      6. Separation of rate limits & per-connection persistence: Independent control message limiter (30 msgs / 10s) and audio frame limiter (100 frames / 1s window, providing 2.0x real-time burst allowance for 50 fps audio). Audio rate-limit history persists across `audio.stop` and subsequent `audio.start` on the same WebSocket connection with rolling-window expiry, preventing rate-limit bypass while resetting only per-stream counters (`streamId`, `chunksReceived`, `sampleFrames`, `pcmBytes`, `terminalPartialReceived`). 50 fps audio streaming does not consume control ping/pong budget.
      7. Processing model: Synchronous count-only, zero buffer retention, zero audio content logging, zero recordings. Clear per-stream state on disconnect, error, or shutdown.
    - **Rationale:** Strict server-side validation ensures malformed audio frames, rate abuses, and protocol sequencing bugs are caught at the gateway boundary before live Gemini bridging is introduced in V2C4D.

21. **Browser-to-Backend PCM Audio Streaming Flow & Four-Way Mutual Exclusion (V2C4C2)**
    - **Decision:**
      1. Reuse the existing `PcmConversionManager` and `audio-capture-processor.js` pipeline via a bounded `onChunk?: (chunk: Uint8Array) => void` consumer callback, eliminating duplicate DSP resampler code while avoiding client-side audio buffer retention.
      2. Strict handshake sequencing: Client sends JSON `audio.start` over `/ws/session` and awaits valid server `audio.ready` with server-generated `streamId` *before* requesting microphone permissions or acquiring hardware audio tracks.
      3. Extend `SessionSocketManager` with dedicated audio methods (`startAudioStream`, `sendAudioFrame`, `stopAudioStream`, `getActiveAudioStream`), enforcing one active audio stream per socket connection.
      4. Stream 20 ms (320 samples / 640 bytes) 16 kHz 16-bit mono PCM chunks as binary WebSocket frames. On Stop, flush the final partial tail chunk (if any) and transmit it as binary, then send JSON `audio.stop` and await `audio.stopped` carrying confirmed server metrics.
      5. Display both client transmitted metrics (`chunksSent`, `bytesSent`, `durationSeconds`) and server confirmed summary (`chunksReceived`, `pcmBytes`, `durationMs`) upon Stop.
      6. Enforce four-way mutual exclusion across Microphone Test, Raw Audio Capture Test, local PCM Conversion Test, and PCM Streaming Test. Starting any one mode disables controls and blocks the other three at both UI and service levels.
      7. Require an established WebSocket connection before PCM streaming can start, with explicit UI callouts.
      8. Support clean consecutive stream restarts on the same open WebSocket connection.
      9. Immediate teardown: abrupt socket disconnection aborts microphone capture and conversion immediately. Unmount and `pagehide` trigger complete resource release.
    - **Rationale:** Strict sequencing prevents orphaned hardware tracks if the backend rejects or disconnects during handshake. Reusing the converter via a non-accumulating callback ensures memory bounds are preserved, while server confirmation provides end-to-end transport verification without connecting external AI APIs.

22. **Saved Conversations Persistence, Separate Dual-Track GridFS Recordings & Read APIs (V3)**
    - **Decision:**
      1. Use the official `mongodb` Node.js driver (`MongoClient`) with one reusable client per backend process (`mongo-client.ts`) closed during `server.ts` graceful shutdown after `sessionGateway.close()`. Validate `MONGODB_URI` and `MONGODB_DB_NAME` lazily when saved conversations or Read APIs initialize.
      2. Store call metadata in `calls` (unique `callId`, newest-first `{ startedAt: -1, _id: -1 }` index) keeping elapsed call `durationMs` distinct from PCM track byte counts and audio durations.
      3. Create the active call record once Gemini confirms readiness (returning `callId` in `audio.ready`) and finalize via one idempotent `finalizeConversation` promise across `user_end`, `browser_disconnect`, `provider_error`, and `server_shutdown`. Return `conversation.finalized` on `audio.stop` before the browser closes its socket, ensuring database failures never appear as `"Call saved."` while preserving live call resilience.
      4. Enable `inputAudioTranscription` and `outputAudioTranscription` only for conversation sessions, accumulating entries in `call_transcript_entries` (`speaker`, `text`, `arrivalOrder`, `timestampMs`) outside the synchronous PCM forwarding path without inventing missing dialogue (`available | partial | unavailable`).
      5. Write caller (16 kHz) and assistant (24 kHz) PCM incrementally to call-owned temp files with bounded async queues, generate canonical WAV headers via streaming `writeWavFromPcmFile` (`wav.ts`), stream into MongoDB GridFS (`call_audio`), and clean up call-owned temp files in `finally`.
      6. Generate concise post-call summaries asynchronously after session closure using `GEMINI_SUMMARY_MODEL` (default `gemini-3.1-flash-lite-preview`), and expose `GET /api/calls`, `GET /api/calls/:callId`, `GET /api/calls/:callId/transcript`, `GET /api/calls/:callId/audio/caller`, and `GET /api/calls/:callId/audio/assistant` (development/local scope until V6 auth).
    - **Rationale:** Separating temporary disk writes, streaming WAV assembly, GridFS uploads, transcription, and post-call summarization from the synchronous audio forwarding path preserves low-latency real-time voice audio while guaranteeing bounded memory and durable persistence across server restarts.

23. **Next.js App Router Migration & V4 Personal Dashboard (V4)**
    - **Decision:**
      1. Migrate `frontend/` from Vite SPA to Next.js 16 App Router (`next dev -p 5173`, `next start -p 5173`) with React 19, TypeScript, Tailwind CSS v4, selected `shadcn/ui` primitives (`radix-ui`), `motion` (`motion/react` wrapped in `<MotionConfig reducedMotion="user">`), and `lucide-react`.
      2. Keep backend origin compatibility at `http://localhost:5173`, replacing `VITE_API_BASE_URL` with `NEXT_PUBLIC_API_BASE_URL` (default `http://localhost:4000`) and serving `public/worklets/audio-capture-processor.js` directly at `/worklets/audio-capture-processor.js`.
      3. Structure App Router routes with strict server/client isolation: `/` (`VoiceHomeView` Client Component housing live call stage + collapsed `DiagnosticsWorkbench`), `/calls` (`CallsListView` consuming `GET /api/calls` cursor pagination), and `/calls/[callId]` (`CallDetailView` displaying status, summary, speaker-ordered transcripts, and dual cross-origin `<audio crossOrigin="anonymous">` WAV players against Express `helmet()`/`cors()`).
      4. Add real playback/interruption activity state (`speaking | listening | interrupted`) in `PcmPlayback` + `useVoiceConversation`, drive the diagnostic `InputMeter` via direct ref DOM transforms (`scaleX`) instead of 22 Hz React state renders, and fix `MicrophoneManager.destroy()` to sync `setState('idle')` on `pagehide` / route navigation unmount.
    - **Rationale:** Provides clean App Router navigation and V4 dashboard workflows while reusing 100% of the verified audio DSP, WebSocket, and V3 MongoDB persistence pipelines without duplicating logic or introducing client/SSR leaks.

24. **Strict Receptionist Behavior, Confirmed `end_call` Tool Call & Redesigned Call Console (V4 Refinement)**
    - **Decision:**
      1. Reinforce `backend/src/config/assistant-persona.ts` (`CONFIGURED_OWNER_CONTEXT`, `RECEPTIONIST_GUARDRAILS`, `END_CALL_TOOL_GUIDANCE`, `buildConversationSystemInstruction()`) so live voice calls act strictly as a Hindi/Hinglish owner receptionist (ask one question at a time, confirm captured message/callback details, refuse unrelated maths/trivia without answering, and never invent unconfigured owner details) while keeping the approved `Everyday Hinglish` and `Hindi Classic` persona voice/style definitions untouched.
      2. Implement confirmed AI-driven call termination via Gemini Live function calling (`END_CALL_FUNCTION_DECLARATION` in `gemini-live.service.ts`) rather than transcript keyword matching. On `end_call`, `session-gateway.ts` gates upstream audio (`toolCallPending`), emits `conversation.ending`, sends `sendToolResponse`, waits for the spoken goodbye reply (`turnComplete` / `endCallGoodbyeWaitMs`), emits `conversation.end_requested`, and idempotently finalizes the MongoDB record with `endReason: 'assistant_end'` while keeping manual `End conversation` (`user_end`) active.
      3. Update frontend playback (`PcmPlayback.whenDrained()`), microphone capture (`PcmStreamingManager.stopMicrophoneCapture()`), socket callbacks (`session-socket.ts`), and `useVoiceConversation.ts` so `end_call` releases microphone tracks immediately while letting the goodbye audio finish playing before awaiting `conversation.finalized`.
      4. Redesign `/`, `/calls`, and `/calls/[callId]` around a calm, orb-free call console displaying assistant role, microphone state + live per-chunk `scaleX` voice activity bar, live duration, call control, explicit save/error feedback, recent calls strip, scan-friendly filterable `/calls` history, clean transcript/WAV playback + two-step `DELETE /api/calls/:callId`, `/settings` page (`GET/PUT /api/settings`) configuring active preset & owner details grounded into `SessionGateway` calls, and secondary collapsible diagnostics with `reducedMotion="user"` accessibility.
    - **Rationale:** Deterministic function calling prevents premature drops when callers merely mention conversational farewell words mid-sentence and ensures final farewell speech completes before call saving finalizes.

---

### Unresolved Decisions & Future Requirements

1. **Multi-Persona Selection (Future):**
   - Future requirement: Users will eventually select from multiple male and female voice personas with different conversational styles. For now, the active preset is selected via `ACTIVE_PERSONA_ID` in code without UI or DB overhead.
2. **WebSocket Server Implementation for Live Audio (V1.2 / V2):**
   - Resolved via `ws` (`noServer: true`) attached to the existing Express HTTP server (`SessionGateway`).
3. **Audio Streaming Format & Sample Rate (V1.4 / V2):**
   - Resolved via AudioWorklet Float32 -> rational polyphase FIR 16 kHz mono PCM16 upstream and 24 kHz PCM playback downstream.
4. **Database & Data Modeling (V3):**
   - Resolved in V3 using the official `mongodb` Node.js driver with `calls`, `call_transcript_entries`, and `call_audio` GridFS bucket.
5. **Telephony Carrier Integration (V5):**
   - Verify an Indian programmable number and bidirectional audio on the owner's Jio line. Exotel Voicebot is the first candidate. Decide selective screening from the real carrier test in checkpoint 5.4.
6. **Frontend Application Framework (V4):**
   - Migrated in V4 from Vite SPA to Next.js 16 App Router (`frontend/`), keeping strict port `5173` compatibility (Decision 23).
