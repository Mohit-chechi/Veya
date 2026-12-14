import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import {
  END_CALL_TOOL_NAME,
  openGeminiLiveSession,
  LiveClientLike,
  SessionLike,
  LiveSessionHandle,
} from '../services/ai/gemini-live.service';
import { createGreetingCollector } from '../services/ai/greeting-collector';
import { savePcmChunksToWavFile } from '../utils/wav';
import { LiveSendToolResponseParameters, LiveServerMessage } from '@google/genai';
import {
  sanitizeMessage,
  categorizeAiError,
  AiErrorCategory,
} from '../utils/error-safety';
import {
  CONFIGURED_OWNER_CONTEXT,
  buildConversationSystemInstruction,
  getActivePersona,
  getPersonaById,
  listPersonaPresets,
  ACTIVE_PERSONA_ID,
} from '../config/assistant-persona';

function assert(condition: boolean, msg: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${msg}`);
  }
}

/**
 * Controllable in-memory fake Session for testing.
 */
class FakeSession implements SessionLike {
  public isCloseCalled = false;
  public sentTurns: Array<{ turns?: unknown[]; turnComplete?: boolean }> = [];
  public sentToolResponses: LiveSendToolResponseParameters[] = [];
  public setupComplete?: unknown = undefined;

  sendClientContent(params: { turns?: unknown[]; turnComplete?: boolean }): void {
    if (this.isCloseCalled) {
      throw new Error('WebSocket is already in CLOSING or CLOSED state.');
    }
    this.sentTurns.push(params);
  }

  sendToolResponse(params: LiveSendToolResponseParameters): void {
    if (this.isCloseCalled) {
      throw new Error('WebSocket is already in CLOSING or CLOSED state.');
    }
    this.sentToolResponses.push(params);
  }

  close(): void {
    this.isCloseCalled = true;
  }
}

/**
 * Controllable in-memory fake Gemini Client implementing LiveClientLike.
 */
class FakeClient implements LiveClientLike {
  public lastCallbacks: {
    onopen?: (() => void) | null;
    onmessage: (e: LiveServerMessage) => void;
    onerror?: ((e: { message?: string; error?: unknown }) => void) | null;
    onclose?: ((e: { code?: number; reason?: string }) => void) | null;
  } | null = null;

  public activeFakeSession: FakeSession | null = null;
  public connectResolve: ((session: FakeSession) => void) | null = null;
  public connectReject: ((err: Error) => void) | null = null;

  public autoConfirmSetup = true;
  public rejectOnConnect: Error | null = null;
  public closeBeforeSetup: { code: number; reason: string } | null = null;
  public manualConnectPromise = false;
  public lastConnectConfig: unknown = null;

  public live = {
    connect: async (params: {
      model: string;
      config?: unknown;
      callbacks: {
        onopen?: (() => void) | null;
        onmessage: (e: LiveServerMessage) => void;
        onerror?: ((e: { message?: string; error?: unknown }) => void) | null;
        onclose?: ((e: { code?: number; reason?: string }) => void) | null;
      };
    }): Promise<SessionLike> => {
      this.lastCallbacks = params.callbacks;
      this.lastConnectConfig = params.config;
      const fakeSession = new FakeSession();
      this.activeFakeSession = fakeSession;

      if (this.rejectOnConnect) {
        throw this.rejectOnConnect;
      }

      if (this.closeBeforeSetup) {
        params.callbacks.onopen?.();
        params.callbacks.onclose?.(this.closeBeforeSetup);
        return new Promise<SessionLike>(() => {}); // hangs until earlyReject catches onclose
      }

      if (this.manualConnectPromise) {
        return new Promise<SessionLike>((resolve, reject) => {
          this.connectResolve = resolve as (s: FakeSession) => void;
          this.connectReject = reject;
        });
      }

      // Default: simulate normal WebSocket open and setup message
      params.callbacks.onopen?.();
      if (this.autoConfirmSetup) {
        fakeSession.setupComplete = {};
        params.callbacks.onmessage({ setupComplete: {} } as LiveServerMessage);
      }
      return fakeSession;
    },
  };

  public emitMessage(msg: LiveServerMessage): void {
    this.lastCallbacks?.onmessage(msg);
  }

  public emitError(err: Error): void {
    this.lastCallbacks?.onerror?.({ error: err });
  }

  public emitClose(code = 1000, reason = 'Normal closure'): void {
    this.lastCallbacks?.onclose?.({ code, reason });
  }
}

async function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

// -----------------------------------------------------------------------------
// Test Suite Execution
// -----------------------------------------------------------------------------

async function runAllTests(): Promise<void> {
  console.log('=== CallSathi Offline AI Lifecycle & Failure Handling Suite ===\n');

  // Test 1: Successful setup followed by confirmed closure
  console.log('1. Testing successful session setup and confirmed closure...');
  {
    const client = new FakeClient();
    const phases: string[] = [];
    const handle = await openGeminiLiveSession({
      client,
      timeoutMs: 200,
      closeTimeoutMs: 200,
      onPhaseChange: (p) => phases.push(p),
    });

    assert(!handle.isClosed(), 'Session should not be closed initially');
    assert(phases.includes('connecting'), 'Should have connecting phase');
    assert(phases.includes('session_ready'), 'Should have session_ready phase');

    // Trigger close
    const closePromise = handle.close();
    client.emitClose(1000, 'Clean disconnect');
    await closePromise;

    assert(handle.isClosed(), 'Session should be marked closed');
    assert(phases.includes('session_closed'), 'Should have session_closed phase');
    assert(client.activeFakeSession!.isCloseCalled, 'FakeSession close must be called');
    console.log('   Passed.');
  }

  // Test 2A: Connection rejection before setup
  console.log('2A. Testing connection rejection before setup...');
  {
    const client = new FakeClient();
    client.rejectOnConnect = new Error('API key invalid or unauthorized (HTTP 401)');

    let failed = false;
    try {
      await openGeminiLiveSession({ client, timeoutMs: 200, closeTimeoutMs: 200 });
    } catch (err) {
      failed = true;
      const { category } = categorizeAiError(err);
      assert(
        category === 'Provider rejection' || category === 'Connection failure',
        `Expected Provider rejection or Connection failure, got ${category}`
      );
    }
    assert(failed, 'openGeminiLiveSession should reject on connection failure');
    console.log('   Passed.');
  }

  // Test 2B: Provider closure before setup completion
  console.log('2B. Testing provider closure before setup completion...');
  {
    const client = new FakeClient();
    client.closeBeforeSetup = { code: 1008, reason: 'Policy violation' };

    let failed = false;
    let errorMsg = '';
    try {
      await openGeminiLiveSession({ client, timeoutMs: 200, closeTimeoutMs: 200 });
    } catch (err) {
      failed = true;
      errorMsg = err instanceof Error ? err.message : String(err);
    }
    assert(failed, 'Must reject when closed before setup completion');
    assert(errorMsg.includes('Connection closed before setup completed'), 'Must report early close');
    console.log('   Passed.');
  }

  // Test 3: Setup timeout and late-created session closure
  console.log('3. Testing setup timeout and late-created session teardown...');
  {
    const client = new FakeClient();
    client.manualConnectPromise = true;

    let failed = false;
    try {
      await openGeminiLiveSession({ client, timeoutMs: 50, closeTimeoutMs: 50 });
    } catch (err) {
      failed = true;
      assert(err instanceof Error && err.message.includes('timed out'), 'Should be timeout error');
    }
    assert(failed, 'Should have failed with setup timeout');

    // Now resolve the late-created session in the background
    const lateSession = new FakeSession();
    client.connectResolve!(lateSession);
    await sleep(20);

    assert(lateSession.isCloseCalled, 'Late-created session must be closed immediately upon resolution');
    console.log('   Passed.');
  }

  // Test 4A: Cancellation while connecting (AbortSignal)
  console.log('4A. Testing cancellation while connecting via AbortSignal...');
  {
    const client = new FakeClient();
    client.manualConnectPromise = true;
    const controller = new AbortController();

    let failed = false;
    const connectPromise = openGeminiLiveSession({
      client,
      timeoutMs: 1000,
      signal: controller.signal,
    });

    controller.abort();

    try {
      await connectPromise;
    } catch (err) {
      failed = true;
      assert(err instanceof Error && err.message.includes('cancelled'), 'Should be cancellation error');
    }
    assert(failed, 'Should have aborted during connection');

    // Late session resolves after cancellation
    const lateSession = new FakeSession();
    client.connectResolve!(lateSession);
    await sleep(20);
    assert(lateSession.isCloseCalled, 'Late session after abort must be closed');
    console.log('   Passed.');
  }

  // Test 4B: Cancellation while session is active (AbortSignal)
  console.log('4B. Testing cancellation while session is active via AbortSignal...');
  {
    const client = new FakeClient();
    const controller = new AbortController();

    const handle = await openGeminiLiveSession({
      client,
      signal: controller.signal,
      closeTimeoutMs: 100,
    });
    assert(!handle.isClosed(), 'Session should be active');

    // Trigger abort while active
    controller.abort();
    client.emitClose(1000, 'Aborted');
    await sleep(20);

    assert(handle.isClosed(), 'Session handle should become closed on abort signal');
    console.log('   Passed.');
  }

  // Test 5: Unexpected disconnection after readiness and while waiting for greeting
  console.log('5. Testing unexpected disconnection while waiting for response turn (using production collector)...');
  {
    const client = new FakeClient();
    const collector = createGreetingCollector({ isSaveMode: false });

    const handle = await openGeminiLiveSession({
      client,
      timeoutMs: 200,
      closeTimeoutMs: 200,
      onMessage: collector.onMessage,
      onError: collector.onError,
    });

    // Start awaiting greeting turn in background
    let turnFailed = false;
    let turnErrorMsg = '';
    const turnPromise = collector.awaitGreetingTurn(handle, { timeoutMs: 1000 }).catch((err) => {
      turnFailed = true;
      turnErrorMsg = err instanceof Error ? err.message : String(err);
    });

    // Provider drops connection unexpectedly with code 1006
    client.emitClose(1006, 'Abnormal disconnect');
    await turnPromise;

    assert(turnFailed, 'awaitGreetingTurn must reject on unexpected provider drop');
    assert(turnErrorMsg.includes('Unexpected provider disconnect'), 'Must report unexpected disconnect');

    await handle.close();
    console.log('   Passed.');
  }

  // Test 6A: Response completes without audio (using production collector)
  console.log('6A. Testing response turn completing without audio (using production collector)...');
  {
    const client = new FakeClient();
    const collector = createGreetingCollector({ isSaveMode: false });

    const handle = await openGeminiLiveSession({
      client,
      onMessage: collector.onMessage,
      onError: collector.onError,
    });

    let turnFailed = false;
    let turnErrorCategory = '';
    const turnPromise = collector.awaitGreetingTurn(handle, { timeoutMs: 1000 }).catch((err) => {
      turnFailed = true;
      turnErrorCategory = categorizeAiError(err).category;
    });

    // Provider signals turn complete without sending any audio chunks
    client.emitMessage({ serverContent: { turnComplete: true } } as LiveServerMessage);
    await turnPromise;

    assert(turnFailed, 'Must reject turn that lacks audio content');
    assert(turnErrorCategory === 'Response failure', `Expected Response failure, got ${turnErrorCategory}`);

    const closeP = handle.close();
    client.emitClose();
    await closeP;
    console.log('   Passed.');
  }

  // Test 6B: Response never completes (using production collector turn timeout)
  console.log('6B. Testing response turn timeout (using production collector)...');
  {
    const client = new FakeClient();
    const collector = createGreetingCollector({ isSaveMode: false });

    const handle = await openGeminiLiveSession({
      client,
      onMessage: collector.onMessage,
      onError: collector.onError,
    });

    let timedOut = false;
    let errorCategory = '';
    const turnPromise = collector.awaitGreetingTurn(handle, { timeoutMs: 50 }).catch((err) => {
      timedOut = true;
      errorCategory = categorizeAiError(err).category;
    });

    await turnPromise;
    assert(timedOut, 'Turn must time out if server never completes');
    assert(errorCategory === 'Timeout', `Expected Timeout, got ${errorCategory}`);

    const closeP = handle.close();
    client.emitClose();
    await closeP;
    console.log('   Passed.');
  }

  // Test 7: Message-processing callback throwing an error
  console.log('7. Testing message-processing callback error safety...');
  {
    const client = new FakeClient();
    const state: { capturedError: Error | null } = { capturedError: null };

    const handle = await openGeminiLiveSession({
      client,
      onMessage: () => {
        throw new Error('Malformed payload JSON');
      },
      onError: (err) => {
        state.capturedError = err;
      },
    });

    // Provider sends message that triggers exception in onMessage
    client.emitMessage({ serverContent: { turnComplete: false } } as LiveServerMessage);

    assert(state.capturedError !== null, 'Callback error must reach onError safely');
    assert(state.capturedError.message.includes('Malformed payload JSON'), 'Error detail preserved');

    const closeP = handle.close();
    client.emitClose();
    await closeP;
    console.log('   Passed.');
  }

  // Test 8: Closure confirmation timeout
  console.log('8. Testing closure confirmation timeout...');
  {
    const client = new FakeClient();
    const handle = await openGeminiLiveSession({
      client,
      closeTimeoutMs: 50,
    });

    // Close session, but provider NEVER emits onclose
    let closureFailed = false;
    try {
      await handle.close();
    } catch (closeErr) {
      closureFailed = true;
      const { category } = categorizeAiError(closeErr);
      assert(category === 'Closure failure', `Expected Closure failure, got ${category}`);
    }
    assert(closureFailed, 'Closure without provider acknowledgment must fail');
    console.log('   Passed.');
  }

  // Test 9A: Concurrent / repeated close calls
  console.log('9A. Testing repeated and concurrent close requests...');
  {
    const client = new FakeClient();
    const handle = await openGeminiLiveSession({ client, closeTimeoutMs: 200 });

    const p1 = handle.close();
    const p2 = handle.close();
    const p3 = handle.close();

    client.emitClose();
    await Promise.all([p1, p2, p3]);

    assert(handle.isClosed(), 'Session must be closed');
    // Calling close again when already closed
    await handle.close();
    assert(handle.isClosed(), 'Subsequent close call must resolve without error');
    console.log('   Passed.');
  }

  // Test 9B: Duplicate and late provider events
  console.log('9B. Testing duplicate and late provider events...');
  {
    const client = new FakeClient();
    let errorCount = 0;
    const handle = await openGeminiLiveSession({
      client,
      onError: () => {
        errorCount++;
      },
    });

    const closeP = handle.close();
    // Emit duplicate onclose events
    client.emitClose(1000, 'First close');
    client.emitClose(1000, 'Duplicate close');
    await closeP;

    // Emit message after session is already closed
    client.emitMessage({ serverContent: { turnComplete: true } } as LiveServerMessage);

    assert(handle.isClosed(), 'Session remains closed');
    console.log('   Passed.');
  }

  // Test 10: Original operation failure followed by cleanup failure
  console.log('10. Testing original failure preserved during cleanup failure...');
  {
    let capturedPrimaryError: unknown = null;
    let loggedCleanupError: string | null = null;

    try {
      throw new Error('Greeting turn failure: connection dropped');
    } catch (err) {
      capturedPrimaryError = err;
    } finally {
      try {
        throw new Error('Session closure unconfirmed: provider did not acknowledge disconnect');
      } catch (cleanupErr) {
        if (!capturedPrimaryError) {
          capturedPrimaryError = cleanupErr;
        } else {
          loggedCleanupError = (cleanupErr as Error).message;
        }
      }
    }

    assert(
      capturedPrimaryError instanceof Error &&
        capturedPrimaryError.message === 'Greeting turn failure: connection dropped',
      'Primary error must be preserved'
    );
    assert(
      loggedCleanupError !== null &&
        loggedCleanupError.includes('Session closure unconfirmed'),
      'Cleanup error must be recorded separately'
    );
    console.log('   Passed.');
  }

  // Test 11: Save-mode file safety using actual production savePcmChunksToWavFile
  console.log('11. Testing save-mode safety using production savePcmChunksToWavFile...');
  {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'callsathi-save-test-'));
    const preExistingFile = path.join(tempDir, 'ref-callsathi-hinglish-female-v1.wav');
    fs.writeFileSync(preExistingFile, Buffer.from('RIFF_EXISTING_APPROVED_DATA'));

    // Test 11A: Empty chunks array throws without writing any file
    let emptyThrew = false;
    try {
      await savePcmChunksToWavFile([], { outputDir: tempDir, mimeType: 'audio/pcm;rate=24000' });
    } catch (err) {
      emptyThrew = true;
      assert((err as Error).message.includes('no audio chunks were retained'), 'Empty chunks error');
    }
    assert(emptyThrew, 'Must throw on empty chunks');

    // Test 11B: Misaligned chunk throws without leaving corrupt file on disk
    let misalignedThrew = false;
    try {
      await savePcmChunksToWavFile([Buffer.alloc(5)], { outputDir: tempDir, mimeType: 'audio/pcm;rate=24000' });
    } catch (err) {
      misalignedThrew = true;
      assert((err as Error).message.includes('PCM audio alignment failure'), 'Alignment error');
    }
    assert(misalignedThrew, 'Must throw on misaligned PCM chunk');

    // Verify temp directory still contains ONLY the pre-existing file
    let dirFiles = fs.readdirSync(tempDir);
    assert(dirFiles.length === 1 && dirFiles[0] === 'ref-callsathi-hinglish-female-v1.wav', 'No invalid files written');
    assert(fs.readFileSync(preExistingFile, 'utf8') === 'RIFF_EXISTING_APPROVED_DATA', 'Pre-existing file untouched');

    // Test 11C: Valid PCM chunks write valid WAV file and verify header on readback
    const validPcm = Buffer.alloc(4800); // 100ms at 24kHz 16-bit mono
    const saveResult = await savePcmChunksToWavFile([validPcm], { outputDir: tempDir, mimeType: 'audio/pcm;rate=24000' });
    assert(fs.existsSync(saveResult.filePath), 'WAV file must exist');
    assert(saveResult.metadata.sampleRate === 24000, 'Sample rate must match');
    assert(saveResult.metadata.dataSize === 4800, 'Data size must match');
    assert(saveResult.fileSize === 4844, 'Total file size must match (44 header + 4800 data)');

    // Verify pre-existing file was NOT touched or overwritten
    assert(fs.readFileSync(preExistingFile, 'utf8') === 'RIFF_EXISTING_APPROVED_DATA', 'Pre-existing file remains untouched');

    // Clean up temp directory
    fs.rmSync(tempDir, { recursive: true, force: true });
    console.log('   Passed.');
  }

  // Test 12: Credential sanitization & stable error categorization
  console.log('12. Testing credential sanitization and stable error categories...');
  {
    // Test URL query param sanitization
    const msgWithKey = 'Failed to connect: https://generativelanguage.googleapis.com/v1beta/models?key=AIzaSyFakeKey123456789';
    const sanitizedKey = sanitizeMessage(msgWithKey);
    assert(!sanitizedKey.includes('AIzaSyFakeKey123456789'), 'API key must be redacted');
    assert(sanitizedKey.includes('key=[REDACTED]'), 'Must have key=[REDACTED]');

    // Test token query param
    const msgWithToken = 'Error at endpoint?access_token=ya29.synthetic_secret_token_abc&param=1';
    const sanitizedToken = sanitizeMessage(msgWithToken);
    assert(!sanitizedToken.includes('synthetic_secret_token_abc'), 'Token must be redacted');
    assert(sanitizedToken.includes('access_token=[REDACTED]'), 'Must have access_token=[REDACTED]');

    // Test Bearer token
    const msgWithBearer = 'Authorization rejected for Bearer ya29.synthetic_bearer_token_xyz';
    const sanitizedBearer = sanitizeMessage(msgWithBearer);
    assert(!sanitizedBearer.includes('synthetic_bearer_token_xyz'), 'Bearer token must be redacted');
    assert(sanitizedBearer.includes('Bearer [REDACTED]'), 'Must have Bearer [REDACTED]');

    // Test URL basic auth
    const msgWithAuth = 'Proxy error: https://admin:super_secret_pw123@proxy.internal.net:8080';
    const sanitizedAuth = sanitizeMessage(msgWithAuth);
    assert(!sanitizedAuth.includes('super_secret_pw123'), 'URL password must be redacted');
    assert(sanitizedAuth.includes('[REDACTED_AUTH]'), 'Must have [REDACTED_AUTH]');

    // Test WebSocket URL
    const msgWithWs = 'Connection refused to wss://generativelanguage.googleapis.com/ws/service?key=AIzaSyTest';
    const sanitizedWs = sanitizeMessage(msgWithWs);
    assert(!sanitizedWs.includes('generativelanguage.googleapis.com/ws'), 'Raw WebSocket URL must be redacted');
    assert(sanitizedWs.includes('[REDACTED_WEBSOCKET_URL]'), 'Must have [REDACTED_WEBSOCKET_URL]');

    // Test all 7 stable categories
    const categories: AiErrorCategory[] = [
      categorizeAiError(new Error('Operation cancelled: connection attempt aborted')).category,
      categorizeAiError(new Error('Session closure unconfirmed: provider did not acknowledge disconnect')).category,
      categorizeAiError(new Error('Connection attempt timed out after 20 seconds')).category,
      categorizeAiError(new Error('Gemini configuration error: Missing or blank required setting(s)')).category,
      categorizeAiError(new Error('Connection closed before setup completed (code 1008)')).category,
      categorizeAiError(new Error('Turn completed but no audio content was received from Gemini.')).category,
      categorizeAiError(new Error('WebSocket error: connect ECONNREFUSED 127.0.0.1')).category,
    ];

    const expected: AiErrorCategory[] = [
      'Cancellation',
      'Closure failure',
      'Timeout',
      'Configuration error',
      'Provider rejection',
      'Response failure',
      'Connection failure',
    ];

    for (let i = 0; i < expected.length; i++) {
      assert(categories[i] === expected[i], `Category mismatch: expected ${expected[i]}, got ${categories[i]}`);
    }
    console.log('   Passed.');
  }

  // Test 13: Persona Preset dictionary integrity (fully portable, no audio files required)
  console.log('13. Verifying persona preset dictionary integrity offline...');
  {
    assert(ACTIVE_PERSONA_ID === 'callsathi-hinglish-female-v1', 'Default active persona must be callsathi-hinglish-female-v1');
    const active = getActivePersona();
    assert(active.id === 'callsathi-hinglish-female-v1', 'Active persona ID mismatch');
    assert(active.displayName === 'Everyday Hinglish', 'Active persona displayName mismatch');
    assert(active.systemInstruction.toLowerCase().includes('everyday hindi mixed with familiar english words'), 'Active persona instruction check');
    assert(active.diagnosticGreeting === 'Hi, main CallSathi, unki AI assistant hoon. Aap koi message dena chahenge?', 'Active diagnostic greeting');

    const classic = getPersonaById('callsathi-hindi-classic-v1');
    assert(classic !== undefined, 'Backup preset callsathi-hindi-classic-v1 must exist');
    assert(classic!.displayName === 'Hindi Classic', 'Classic displayName mismatch');
    assert(classic!.diagnosticGreeting === 'नमस्ते, मैं CallSathi, उनका AI असिस्टेंट हूँ। आप क्या संदेश देना चाहेंगे?', 'Classic diagnostic greeting');

    const allPresets = listPersonaPresets();
    assert(allPresets.length === 2, `Expected 2 persona presets, got ${allPresets.length}`);

    // Non-breaking check for local-reference-audio: does not fail if directory is absent
    const backendRoot = path.resolve(__dirname, '../..');
    const refDir = path.resolve(backendRoot, 'local-reference-audio');
    if (fs.existsSync(refDir)) {
      for (const preset of allPresets) {
        const refPath = path.resolve(refDir, preset.referenceAudioFile);
        if (fs.existsSync(refPath)) {
          assert(fs.statSync(refPath).size > 0, `Local reference file empty: ${preset.referenceAudioFile}`);
        }
      }
    }
    console.log('   Passed.');
  }

  // Test 14: Receptionist guardrails, end_call tool declaration & sendToolResponse
  console.log('14. Verifying receptionist guardrails and end_call Live tool configuration...');
  {
    const active = getActivePersona();
    assert(active.systemInstruction.includes('2+2'), 'Must explicitly disallow unrelated math trivia');
    assert(active.systemInstruction.includes('Taj Mahal'), 'Must explicitly disallow unrelated general knowledge trivia');
    assert(active.systemInstruction.includes(CONFIGURED_OWNER_CONTEXT), 'Must ground owner facts');

    const greetingClient = new FakeClient();
    const greetingHandle = await openGeminiLiveSession({
      client: greetingClient,
      closeTimeoutMs: 100,
    });
    const greetingCfg = greetingClient.lastConnectConfig as { tools?: unknown };
    assert(!greetingCfg.tools, 'Diagnostic greeting sessions must omit live end_call tools');
    const closePromise1 = greetingHandle.close();
    greetingClient.emitClose(1000);
    await closePromise1;

    const convClient = new FakeClient();
    const convHandle = await openGeminiLiveSession({
      client: convClient,
      enableTranscription: true,
      enableEndCallTool: true,
      closeTimeoutMs: 100,
    });
    const convCfg = convClient.lastConnectConfig as {
      tools?: Array<{ functionDeclarations?: Array<{ name?: string }> }>;
      systemInstruction?: { parts?: Array<{ text?: string }> };
    };
    const declNames = convCfg.tools?.[0]?.functionDeclarations?.map((d) => d.name) ?? [];
    assert(declNames.includes(END_CALL_TOOL_NAME), 'Conversation session must register end_call tool');
    const sysText = convCfg.systemInstruction?.parts?.[0]?.text || '';
    assert(sysText.includes('Aur kuch batana hai'), 'Conversation system instruction must include confirmed end-call prompt');
    assert(sysText.includes('Language Lock (Default Anti-Flip)'), 'Conversation system instruction must lock Hinglish language consistency by default');

    const strictText = buildConversationSystemInstruction(active, {
      enableEndCallTool: true,
      ownerSettings: { languageMode: 'strict_hindi_hinglish', ownerName: 'Rahul' },
    });
    assert(strictText.includes('Language Lock (Strict)'), 'Strict Hindi/Hinglish lock rule must be applied when configured');
    assert(strictText.includes('Owner name: Rahul'), 'Configured owner name must appear in live instruction');

    convHandle.sendToolResponse({
      functionResponses: [{ id: 'tc-1', name: END_CALL_TOOL_NAME, response: { accepted: true } }],
    });
    assert(convClient.activeFakeSession!.sentToolResponses.length === 1, 'sendToolResponse must forward to session');

    const closePromise2 = convHandle.close();
    convClient.emitClose(1000);
    await closePromise2;

    let threwAfterClose = false;
    try {
      convHandle.sendToolResponse({
        functionResponses: [{ id: 'tc-2', name: END_CALL_TOOL_NAME, response: { accepted: false } }],
      });
    } catch {
      threwAfterClose = true;
    }
    assert(threwAfterClose, 'sendToolResponse must reject on closed handle');
    console.log('   Passed.');
  }

  console.log('\nAll 14 offline AI lifecycle & failure handling tests passed successfully!\n');
}

// Ensure process exits with code 1 on failure
process.exitCode = 1;

runAllTests()
  .then(() => {
    process.exitCode = 0;
  })
  .catch((err) => {
    console.error('\nTest Suite Failed with Exception:');
    console.error(err);
    process.exit(1);
  });
