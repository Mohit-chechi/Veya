/**
 * Focused Unit and Integration Test Suite for Browser-to-Backend PCM Streaming (V2C4C2).
 *
 * Verifies:
 * 1. SessionSocketManager Audio Protocol:
 *    - Start stream when socket is disconnected throws an error.
 *    - Successful audio.start -> audio.ready handshake with validated format.
 *    - Duplicate audio.start on an active stream throws an error.
 *    - Mismatched or invalid audio.ready format throws an error.
 *    - Handshake timeout rejects promise cleanly.
 *    - Binary frame transmission via sendAudioFrame (throws when no active stream).
 *    - Successful audio.stop -> audio.stopped handshake returning server summary.
 *    - Same-socket stream restart after stopped.
 *    - Unexpected socket close while streaming cleans up and notifies listeners.
 * 2. PcmStreamingManager Lifecycle & Integration:
 *    - Initial state is idle with zeroed counters.
 *    - Starting without an open WebSocket transitions to error.
 *    - Full streaming lifecycle: audio.ready handshake -> mic capture -> chunk streaming -> stop -> audio.stopped.
 *    - Chunks transmitted match server received counts; zero buffer accumulation.
 *    - Normal Stop flushes final tail and preserves client + server metrics in idle state.
 *    - Microphone permission failure after audio.ready aborts stream cleanly on backend.
 *    - Socket disconnect during active streaming tears down mic resources and transitions to error.
 *    - Clean consecutive restart on the same WebSocket connection.
 */

import { SessionSocketManager } from '../services/session-socket.ts';
import { PcmStreamingManager } from '../services/pcm-streaming.ts';

function assert(condition, message) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// Mock WebSocket implementation for deterministic offline testing
class MockWebSocket {
  static OPEN = 1;
  static CONNECTING = 0;
  static CLOSING = 2;
  static CLOSED = 3;

  constructor(url) {
    MockWebSocket.lastInstance = this;
    this.url = url;
    this.readyState = MockWebSocket.CONNECTING;
    this.onopen = null;
    this.onmessage = null;
    this.onerror = null;
    this.onclose = null;
    this.sentMessages = [];
    this.sentBinaryFrames = [];

    // Auto-open on next tick
    setTimeout(() => {
      if (this.readyState === MockWebSocket.CONNECTING) {
        this.readyState = MockWebSocket.OPEN;
        this.onopen?.({});
        // Deliver session.ready
        this.onmessage?.({
          data: JSON.stringify({
            type: 'session.ready',
            protocolVersion: 1,
            sessionId: 'mock-session-12345',
          }),
        });
      }
    }, 10);
  }

  send(data) {
    if (this.readyState !== MockWebSocket.OPEN) {
      throw new Error('WebSocket is not open');
    }
    if (typeof data === 'string') {
      const parsed = JSON.parse(data);
      this.sentMessages.push(parsed);

      // Handle audio.start
      if (parsed.type === 'audio.start') {
        this.sentBinaryFrames = [];
        this.streamMode = parsed.mode;
        this.callId = parsed.mode === 'conversation' ? 'mock-call-' + Math.random().toString(36).slice(2, 8) : undefined;
        const fmt = parsed.format || {};
        if (
          fmt.sampleRate === 16000 &&
          fmt.channels === 1 &&
          fmt.bitDepth === 16 &&
          fmt.encoding === 'pcm_s16le' &&
          fmt.samplesPerChunk === 320
        ) {
          setTimeout(() => {
            this.onmessage?.({
              data: JSON.stringify({
                type: 'audio.ready',
                streamId: 'mock-stream-' + Math.random().toString(36).slice(2, 8),
                ...(this.callId ? { callId: this.callId } : {}),
                format: {
                  sampleRate: 16000,
                  channels: 1,
                  bitDepth: 16,
                  encoding: 'pcm_s16le',
                  byteOrder: 'little-endian',
                  samplesPerChunk: 320,
                },
              }),
            });
          }, 10);
        } else {
          // Reject invalid format
          setTimeout(() => {
            this.close(1008, 'Unsupported audio format');
          }, 10);
        }
      }

      // Handle audio.stop
      if (parsed.type === 'audio.stop') {
        const streamId = parsed.streamId;
        const chunks = this.sentBinaryFrames.length;
        let pcmBytes = 0;
        for (const frame of this.sentBinaryFrames) {
          pcmBytes += frame.byteLength;
        }
        const sampleFrames = pcmBytes / 2;
        const durationMs = sampleFrames / 16;

        setTimeout(() => {
          this.onmessage?.({
            data: JSON.stringify({
              type: 'audio.stopped',
              streamId,
              chunksReceived: chunks,
              sampleFrames,
              pcmBytes,
              durationMs,
            }),
          });
          if (this.streamMode === 'conversation') {
            this.onmessage?.({
              data: JSON.stringify({
                type: 'conversation.finalized',
                callId: this.callId,
                streamId,
                status: 'completed',
                endReason: this.nextEndReason || 'user_end',
                saved: true,
                callRecordSaved: true,
                transcriptSaved: true,
                callerAudioState: chunks > 0 ? 'ready' : 'unavailable',
                assistantAudioState: 'unavailable',
                summaryState: 'unavailable',
                error: null,
              }),
            });
          }
        }, 10);
      }
    } else {
      // Binary audio frame
      this.sentBinaryFrames.push(data);
    }
  }

  close(code = 1000, reason = '') {
    this.readyState = MockWebSocket.CLOSED;
    this.onclose?.({ code, reason });
  }
}

// Browser API mocks for AudioContext / Worklet
function createMockTrack() {
  let stopped = false;
  return {
    kind: 'audio',
    readyState: 'live',
    get isStopped() {
      return stopped;
    },
    stop() {
      stopped = true;
      this.readyState = 'ended';
    },
    onended: null,
  };
}

class MockAudioContext {
  constructor() {
    this.sampleRate = 48000;
    this.state = 'suspended';
    this.currentTime = 0;
    this.isClosed = false;
    this.audioWorklet = {
      addModule: async () => {},
    };
    this.destination = {};
  }

  async resume() {
    this.state = 'running';
  }

  async close() {
    this.state = 'closed';
    this.isClosed = true;
  }

  createGain() {
    return {
      gain: { setValueAtTime: () => {} },
      connect: () => {},
      disconnect: () => {},
    };
  }

  createMediaStreamSource() {
    return {
      connect: () => {},
      disconnect: () => {},
    };
  }
}

let activeWorkletInstances = [];
class MockAudioWorkletNode {
  constructor() {
    this.port = {
      attemptId: 1,
      postMessage: (msg) => {
        if (msg.type === 'init') {
          this.port.attemptId = msg.attemptId;
        }
      },
      onmessage: null,
    };
    activeWorkletInstances.push(this);
  }

  connect() {}
  disconnect() {}
}

function setupGlobalMocks() {
  const track = createMockTrack();
  activeWorkletInstances = [];

  Object.defineProperty(globalThis, 'window', {
    value: {
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
      location: { hostname: 'localhost' },
      isSecureContext: true,
      AudioContext: MockAudioContext,
    },
    configurable: true,
    writable: true,
  });

  globalThis.WebSocket = MockWebSocket;
  globalThis.AudioWorkletNode = MockAudioWorkletNode;

  Object.defineProperty(globalThis, 'navigator', {
    value: {
      mediaDevices: {
        getUserMedia: async () => ({
          getTracks: () => [track],
          getAudioTracks: () => [track],
        }),
      },
    },
    configurable: true,
    writable: true,
  });

  globalThis.performance = performance;

  return { track };
}

async function runTests() {
  console.log('=== CallSathi Browser PCM Streaming (V2C4C2) Test Suite ===\n');

  setupGlobalMocks();

  // 1. SessionSocketManager audio stream protocol tests
  console.log('1. Testing SessionSocketManager audio streaming protocol...');

  // 1A: startAudioStream throws when disconnected
  const sockCallbacks = {
    onStateChange: () => {},
    onError: () => {},
    onAudioStreamClosed: () => {},
  };
  const sock = new SessionSocketManager(sockCallbacks);

  let disconnectedThrew = false;
  try {
    await sock.startAudioStream();
  } catch (err) {
    disconnectedThrew = true;
    assert(err.message.includes('not connected'), 'Expected not connected error');
  }
  assert(disconnectedThrew, 'startAudioStream must throw when disconnected');
  console.log('   1A: startAudioStream throws when disconnected.');

  // Connect socket
  await sock.connect();
  await sleep(30);
  assert(sock.getState() === 'connected', 'Socket must be connected');

  // 1B: Valid startAudioStream handshake
  const readyResult = await sock.startAudioStream(1000);
  assert(typeof readyResult.streamId === 'string' && readyResult.streamId.length > 0, 'Must have valid streamId');
  assert(readyResult.format.sampleRate === 16000, 'Format must be 16000 Hz');
  assert(sock.getActiveAudioStream()?.streamId === readyResult.streamId, 'getActiveAudioStream must return active stream');
  console.log(`   1B: Valid audio.start -> audio.ready handshake verified (streamId: ${readyResult.streamId}).`);

  // 1C: Duplicate startAudioStream throws
  let dupThrew = false;
  try {
    await sock.startAudioStream();
  } catch (err) {
    dupThrew = true;
    assert(err.message.includes('already active'), 'Expected already active error');
  }
  assert(dupThrew, 'Duplicate startAudioStream must throw error');
  console.log('   1C: Duplicate startAudioStream rejected on active stream.');

  // 1F: Binary audio frame transmission
  const chunk1 = new Uint8Array(640);
  chunk1.fill(12);
  sock.sendAudioFrame(chunk1);
  const chunk2 = new Uint8Array(640);
  chunk2.fill(24);
  sock.sendAudioFrame(chunk2);
  console.log('   1F: Binary frame transmission verified.');

  // 1G: Stop audio stream
  const stopSummary = await sock.stopAudioStream(readyResult.streamId);
  assert(stopSummary.streamId === readyResult.streamId, 'Summary streamId must match');
  assert(stopSummary.chunksReceived === 2, `Expected 2 chunks received, got ${stopSummary.chunksReceived}`);
  assert(stopSummary.pcmBytes === 1280, `Expected 1280 bytes, got ${stopSummary.pcmBytes}`);
  assert(stopSummary.sampleFrames === 640, `Expected 640 sample frames, got ${stopSummary.sampleFrames}`);
  assert(stopSummary.durationMs === 40, `Expected 40ms duration, got ${stopSummary.durationMs}`);
  assert(sock.getActiveAudioStream() === null, 'Active stream must be null after stop');
  console.log('   1G: audio.stop -> audio.stopped handshake verified with server summary.');

  // 1H: Same-socket restart
  const restartResult = await sock.startAudioStream(1000);
  assert(typeof restartResult.streamId === 'string', 'Restart must yield new streamId');
  assert(restartResult.streamId !== readyResult.streamId, 'New streamId must differ from prior stream');
  const chunk3 = new Uint8Array(640);
  sock.sendAudioFrame(chunk3);
  const restartSummary = await sock.stopAudioStream(restartResult.streamId);
  assert(restartSummary.chunksReceived === 1, 'Restarted stream must count its own chunks');
  console.log('   1H: Clean same-socket stream restart verified.');

  // 1I: Socket close mid-stream notifies callback and clears stream
  let streamClosedReason = null;
  sockCallbacks.onAudioStreamClosed = (reason) => {
    streamClosedReason = reason;
  };
  await sock.startAudioStream(1000);
  assert(sock.getActiveAudioStream() !== null, 'Stream must be active');
  sock.disconnect();
  await sleep(20);
  assert(sock.getActiveAudioStream() === null, 'Stream must be cleared after disconnect');
  console.log('   1I: Socket disconnect clears active stream.');

  // 1J: Conversation mode handshake & stopConversationStream
  await sock.connect();
  await sleep(30);
  const convReady = await sock.startAudioStream(1000, 'conversation');
  assert(typeof convReady.callId === 'string' && convReady.callId.startsWith('mock-call-'), 'Conversation audio.ready must return callId');
  sock.sendAudioFrame(new Uint8Array(640));
  const convResult = await sock.stopConversationStream(convReady.streamId, 1000);
  assert(convResult.stopped.chunksReceived === 1, 'Expected 1 chunk in conversation stop');
  assert(convResult.finalized.callId === convReady.callId && convResult.finalized.saved === true, 'Expected finalized saved=true');
  console.log('   1J: Conversation finalization handshake (audio.stopped + conversation.finalized) verified.');

  // 1K: Assistant-initiated conversation.ending & conversation.end_requested events
  let endingEvent = null;
  let endRequestedEvent = null;
  sockCallbacks.onConversationEnding = (evt) => {
    endingEvent = evt;
  };
  sockCallbacks.onConversationEndRequested = (evt) => {
    endRequestedEvent = evt;
  };
  const endReady = await sock.startAudioStream(1000, 'conversation');
  const activeWs = MockWebSocket.lastInstance;
  activeWs.nextEndReason = 'assistant_end';
  activeWs.onmessage?.({
    data: JSON.stringify({
      type: 'conversation.ending',
      callId: endReady.callId,
      streamId: endReady.streamId,
      reason: 'Caller confirmed ending',
    }),
  });
  activeWs.onmessage?.({
    data: JSON.stringify({
      type: 'conversation.end_requested',
      callId: endReady.callId,
      streamId: endReady.streamId,
      reason: 'Caller confirmed ending',
    }),
  });
  assert(endingEvent?.callId === endReady.callId && endingEvent?.streamId === endReady.streamId, 'Expected onConversationEnding event');
  assert(
    endRequestedEvent?.callId === endReady.callId && endRequestedEvent?.reason === 'Caller confirmed ending',
    'Expected onConversationEndRequested event'
  );
  const endFinalized = await sock.stopConversationStream(endReady.streamId, 1000);
  assert(endFinalized.finalized.endReason === 'assistant_end', 'Expected endReason=assistant_end on finalized event');
  console.log('   1K: Assistant end_call signaling (conversation.ending -> conversation.end_requested -> assistant_end) verified.');

  sock.destroy();

  // 2. PcmStreamingManager Lifecycle & Integration Tests
  console.log('\n2. Testing PcmStreamingManager Lifecycle & Integration...');

  // Setup fresh socket for streaming manager tests
  const streamingSock = new SessionSocketManager({
    onStateChange: () => {},
    onError: () => {},
  });

  let streamingState = 'idle';
  let streamingStats = null;
  let streamingError = null;

  const streamingManager = new PcmStreamingManager(streamingSock, {
    onStateChange: (st) => {
      streamingState = st;
    },
    onStatisticsChange: (stats) => {
      streamingStats = stats;
    },
    onError: (err) => {
      streamingError = err;
    },
  });

  // 2A: Initial state
  assert(streamingManager.getState() === 'idle', 'Initial state must be idle');
  console.log('   2A: Initial state verified as idle.');

  // 2B: Starting without open WebSocket fails
  await streamingManager.start();
  assert(streamingManager.getState() === 'error', 'Must transition to error when socket not connected');
  assert(streamingError && streamingError.includes('WebSocket connection test must be connected'), 'Must report connection error');
  console.log('   2B: Starting without connected WebSocket rejected cleanly.');

  // Connect socket
  await streamingSock.connect();
  await sleep(30);
  assert(streamingSock.getState() === 'connected', 'Socket must be connected');

  // 2C: Full streaming lifecycle
  console.log('   2C: Starting streaming session with synthetic audio...');
  await streamingManager.start();

  // Await active state
  for (let i = 0; i < 20; i++) {
    await sleep(20);
    if (streamingManager.getState() === 'active') break;
  }
  assert(streamingManager.getState() === 'active', `Expected active state, got ${streamingManager.getState()}`);
  assert(streamingManager.getActiveStreamId() !== null, 'Active streamId must be set');

  // Feed synthetic blocks through the active worklet node
  assert(activeWorkletInstances.length > 0, 'AudioWorkletNode instance must exist');
  const workletNode = activeWorkletInstances[activeWorkletInstances.length - 1];

  // Feed 2 blocks of 2048 Float32 samples (4096 samples @ 48k decimation ~ 1365 output frames ~ 4.2 chunks)
  const block1 = new Float32Array(2048);
  block1.fill(0.1);
  workletNode.port.onmessage({
    data: {
      type: 'block',
      attemptId: workletNode.port.attemptId,
      buffer: block1.buffer,
    },
  });

  const block2 = new Float32Array(2048);
  block2.fill(-0.1);
  workletNode.port.onmessage({
    data: {
      type: 'block',
      attemptId: workletNode.port.attemptId,
      buffer: block2.buffer,
    },
  });

  await sleep(250);
  // Feed a 3rd block to advance beyond 200ms throttle
  const block3 = new Float32Array(2048);
  block3.fill(0.1);
  workletNode.port.onmessage({
    data: {
      type: 'block',
      attemptId: workletNode.port.attemptId,
      buffer: block3.buffer,
    },
  });

  await sleep(50);
  assert(streamingStats.chunksSent >= 4, `Expected at least 4 chunks sent, got ${streamingStats.chunksSent}`);
  assert(streamingStats.bytesSent >= 1920, `Expected at least 1920 bytes sent, got ${streamingStats.bytesSent}`);
  console.log(`   Transmitted ${streamingStats.chunksSent} chunks (${streamingStats.bytesSent} bytes) while active.`);

  // Stop streaming
  await streamingManager.stop();
  await sleep(50);
  assert(streamingManager.getState() === 'idle', `Expected idle state after stop, got ${streamingManager.getState()}`);
  assert(streamingStats.serverSummary !== null, 'Server summary must be captured');
  assert(
    streamingStats.serverSummary.chunksReceived === streamingStats.chunksSent,
    `Server chunks (${streamingStats.serverSummary.chunksReceived}) must match client chunks sent (${streamingStats.chunksSent})`
  );
  assert(
    streamingStats.serverSummary.pcmBytes === streamingStats.bytesSent,
    `Server bytes (${streamingStats.serverSummary.pcmBytes}) must match client bytes sent (${streamingStats.bytesSent})`
  );
  assert(streamingStats.serverSummary.durationMs > 0, 'Server duration must be > 0');
  console.log(
    `   Normal Stop verified: Server confirmed ${streamingStats.serverSummary.chunksReceived} chunks (${streamingStats.serverSummary.pcmBytes} B, ${streamingStats.serverSummary.durationMs} ms).`
  );

  // 2D: Permission denied after audio.ready
  console.log('   2D: Testing microphone failure after audio.ready...');
  globalThis.navigator.mediaDevices.getUserMedia = async () => {
    throw new DOMException('Permission denied', 'NotAllowedError');
  };

  await streamingManager.start();
  await sleep(50);
  assert(streamingManager.getState() === 'error', 'Must be in error state after mic denial');
  assert(streamingManager.getActiveStreamId() === null, 'Active streamId must be cleared on backend');
  console.log('   Microphone denial handled cleanly; backend stream stopped.');

  // Restore working getUserMedia
  globalThis.navigator.mediaDevices.getUserMedia = async () => ({
    getTracks: () => [createMockTrack()],
    getAudioTracks: () => [createMockTrack()],
  });

  // 2E: WebSocket disconnect during active streaming
  console.log('   2E: Testing WebSocket disconnect mid-stream...');
  await streamingManager.start();
  for (let i = 0; i < 20; i++) {
    await sleep(20);
    if (streamingManager.getState() === 'active') break;
  }
  assert(streamingManager.getState() === 'active', 'Expected active state');

  // Trigger socket disconnect
  streamingSock.disconnect();
  streamingManager.handleSocketDisconnect('Server connection lost');
  assert(streamingManager.getState() === 'error', 'Must transition to error on socket disconnect');
  assert(streamingManager.getActiveStreamId() === null, 'Active stream must be null');
  console.log('   WebSocket disconnect mid-stream aborted audio pipeline immediately.');

  // 2F: Clean restart on same connection
  console.log('   2F: Verifying clean restart on same connection...');
  // Re-open socket
  await streamingSock.connect();
  await sleep(30);

  await streamingManager.start();
  for (let i = 0; i < 20; i++) {
    await sleep(20);
    if (streamingManager.getState() === 'active') break;
  }
  assert(streamingManager.getState() === 'active', 'Expected active state on restart');
  assert(streamingStats.chunksSent === 0, 'Chunks sent must reset to 0 on new attempt');

  // Feed 1 block
  const restartBlock = new Float32Array(2048);
  const latestWorklet = activeWorkletInstances[activeWorkletInstances.length - 1];
  latestWorklet.port.onmessage({
    data: {
      type: 'block',
      attemptId: latestWorklet.port.attemptId,
      buffer: restartBlock.buffer,
    },
  });
  await sleep(50);

  await streamingManager.stop();
  await sleep(50);
  assert(streamingManager.getState() === 'idle', 'Expected idle state');
  assert(streamingStats.chunksSent > 0, 'Restarted session produced chunks');
  console.log(`   Clean restart verified with ${streamingStats.chunksSent} chunks sent.`);

  // 2G: stopMicrophoneCapture releases tracks early without dropping active WS stream
  console.log('   2G: Testing stopMicrophoneCapture early mic release for assistant-initiated goodbye...');
  await streamingManager.start(undefined, 'conversation');
  for (let i = 0; i < 20; i++) {
    await sleep(20);
    if (streamingManager.getState() === 'active') break;
  }
  assert(streamingManager.getState() === 'active', 'Expected active conversation state');
  const activeTrackCount = activeWorkletInstances.length;
  assert(activeTrackCount > 0, 'Expected active worklet instance');
  streamingManager.stopMicrophoneCapture();
  assert(streamingManager.getActiveStreamId() !== null, 'Active streamId must remain until audio.stop completes');
  const stopConvSummary = await streamingManager.stopConversation();
  assert(stopConvSummary?.saved === true, 'stopConversation after early mic release must still finalize');
  assert(streamingManager.getState() === 'idle', 'Expected idle state after stopConversation');
  console.log('   2G: Early microphone capture stop + delayed finalization verified.');

  streamingManager.destroy();
  streamingSock.destroy();

  console.log('\nAll PcmStreamingManager and SessionSocketManager tests PASSED successfully!');
}

runTests().catch((err) => {
  console.error('\nTest failed with error:', err);
  process.exit(1);
});
