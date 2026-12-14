/**
 * Focused Lifecycle & Ownership Test Suite for PcmConversionManager (V2C4B Hardening).
 *
 * Verifies:
 * 1. Cancellation during AudioContext.resume() closes context and stops stream tracks.
 * 2. Cancellation during audioWorklet.addModule() closes context and stops stream tracks.
 * 3. Setup failure after getUserMedia() (e.g. addModule rejection) stops stream tracks and closes context.
 * 4. Overlapping old and new attempts: abandoned attempt 1 cannot destroy active attempt 2 resources.
 * 5. Normal Stop flushes final tail and preserves session metrics in idle state.
 * 6. New start attempt resets prior session metrics.
 * 7. Error abort (overrun, failure) discards pending tail without flushing and sets error state.
 */

import { PcmConversionManager } from '../services/pcm-conversion.ts';
import { createPcmConverter } from '../services/pcm-converter.ts';

function assert(condition, message) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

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

function createMockStream(track) {
  const tracks = [track];
  return {
    getTracks: () => tracks,
    getAudioTracks: () => tracks,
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

class MockAudioWorkletNode {
  constructor() {
    this.port = {
      postMessage: () => {},
      onmessage: null,
    };
  }

  connect() {}
  disconnect() {}
}

// Set up browser-like global environment for Node.js
function setupGlobalMocks(overrides = {}) {
  const track = createMockTrack();
  const stream = createMockStream(track);

  Object.defineProperty(globalThis, 'window', {
    value: {
      isSecureContext: true,
      location: { hostname: 'localhost' },
      AudioContext: overrides.AudioContext || MockAudioContext,
    },
    configurable: true,
    writable: true,
  });

  Object.defineProperty(globalThis, 'navigator', {
    value: {
      mediaDevices: {
        getUserMedia: overrides.getUserMedia || (async () => stream),
      },
    },
    configurable: true,
    writable: true,
  });

  globalThis.AudioWorkletNode = overrides.AudioWorkletNode || MockAudioWorkletNode;

  return { track, stream };
}

async function runLifecycleTests() {
  console.log('=== PcmConversionManager Lifecycle & Ownership Test Suite ===\n');

  // Test 1: Cancellation during AudioContext.resume()
  console.log('1. Testing cancellation during AudioContext.resume()...');
  {
    let resumePromiseResolve;
    class SuspendCtx extends MockAudioContext {
      async resume() {
        return new Promise((resolve) => {
          resumePromiseResolve = resolve;
        });
      }
    }

    const { track } = setupGlobalMocks({ AudioContext: SuspendCtx });

    let latestState = 'idle';
    const manager = new PcmConversionManager({
      onStateChange: (s) => (latestState = s),
      onStatisticsChange: () => {},
      onError: () => {},
    });

    const startPromise = manager.start();
    // Yield to let getUserMedia finish and reach audioContext.resume()
    await new Promise((r) => setTimeout(r, 10));

    assert(latestState === 'requesting', `Expected requesting state, got ${latestState}`);
    assert(!track.isStopped, 'Track should still be running while resume is pending');

    // User cancels during resume
    manager.stop();
    assert(track.isStopped, 'Track must be stopped immediately when manager.stop() is called during resume');

    // Belated resume resolution
    resumePromiseResolve();
    await startPromise;

    assert(manager.getState() === 'idle', `Manager must be idle after cancellation, got ${manager.getState()}`);
    console.log('   Cancellation during resume() verified: track stopped, state returned to idle.');
  }

  // Test 2: Cancellation during audioWorklet.addModule()
  console.log('2. Testing cancellation during audioWorklet.addModule()...');
  {
    let addModuleResolve;
    let createdContext;
    class SlowWorkletCtx extends MockAudioContext {
      constructor() {
        super();
        createdContext = this;
        this.audioWorklet = {
          addModule: () =>
            new Promise((resolve) => {
              addModuleResolve = resolve;
            }),
        };
      }
    }

    const { track } = setupGlobalMocks({ AudioContext: SlowWorkletCtx });

    const manager = new PcmConversionManager({
      onStateChange: () => {},
      onStatisticsChange: () => {},
      onError: () => {},
    });

    const startPromise = manager.start();
    await new Promise((r) => setTimeout(r, 10));

    assert(!track.isStopped, 'Track should be live while addModule is pending');
    assert(!createdContext.isClosed, 'Context should be open while addModule is pending');

    // User stops while addModule is pending
    manager.stop();

    assert(track.isStopped, 'Track must be stopped when stop() is called during addModule');
    assert(createdContext.isClosed, 'AudioContext must be closed when stop() is called during addModule');

    addModuleResolve();
    await startPromise;

    assert(manager.getState() === 'idle', 'Manager must remain idle after belated addModule resolve');
    console.log('   Cancellation during addModule() verified: track stopped and context closed.');
  }

  // Test 3: Setup failure after getUserMedia() (addModule rejection)
  console.log('3. Testing setup failure after getUserMedia() (addModule rejects)...');
  {
    let createdContext;
    class FailingWorkletCtx extends MockAudioContext {
      constructor() {
        super();
        createdContext = this;
        this.audioWorklet = {
          addModule: async () => {
            throw new Error('404 Module Not Found');
          },
        };
      }
    }

    const { track } = setupGlobalMocks({ AudioContext: FailingWorkletCtx });

    let capturedError = null;
    const manager = new PcmConversionManager({
      onStateChange: () => {},
      onStatisticsChange: () => {},
      onError: (err) => (capturedError = err),
    });

    await manager.start();

    assert(manager.getState() === 'error', 'Manager state must be error upon addModule failure');
    assert(capturedError && capturedError.code === 'WORKLET_LOAD_FAILED', 'Error code must be WORKLET_LOAD_FAILED');
    assert(track.isStopped, 'Track must be stopped when addModule fails');
    assert(createdContext.isClosed, 'AudioContext must be closed when addModule fails');
    console.log('   Setup failure handled cleanly: resources released and error reported.');
  }

  // Test 4: Overlapping old and new attempts
  console.log('4. Testing overlapping old and new attempts...');
  {
    let attempt1AddModuleResolve;
    let context1;
    let context2;
    let ctxCount = 0;

    class MultiCtx extends MockAudioContext {
      constructor() {
        super();
        ctxCount++;
        if (ctxCount === 1) {
          context1 = this;
          this.audioWorklet = {
            addModule: () =>
              new Promise((resolve) => {
                attempt1AddModuleResolve = resolve;
              }),
          };
        } else {
          context2 = this;
          this.audioWorklet = {
            addModule: async () => {},
          };
        }
      }
    }

    const track1 = createMockTrack();
    const stream1 = createMockStream(track1);
    const track2 = createMockTrack();
    const stream2 = createMockStream(track2);

    let gumCount = 0;
    setupGlobalMocks({
      AudioContext: MultiCtx,
      getUserMedia: async () => {
        gumCount++;
        return gumCount === 1 ? stream1 : stream2;
      },
    });

    const manager = new PcmConversionManager({
      onStateChange: () => {},
      onStatisticsChange: () => {},
      onError: () => {},
    });

    // Start attempt 1
    const start1 = manager.start();
    await new Promise((r) => setTimeout(r, 10));

    // Cancel attempt 1 and start attempt 2
    manager.stop();
    assert(track1.isStopped, 'Attempt 1 track must be stopped by stop()');
    assert(context1.isClosed, 'Attempt 1 context must be closed by stop()');

    const start2 = manager.start();
    await start2;

    assert(manager.getState() === 'active', 'Attempt 2 must be active');
    assert(!track2.isStopped, 'Attempt 2 track must remain active');
    assert(!context2.isClosed, 'Attempt 2 context must remain open');

    // Belated resolution of attempt 1 addModule
    attempt1AddModuleResolve();
    await start1;

    // Verify attempt 1 did NOT touch attempt 2's active state
    assert(manager.getState() === 'active', 'Belated attempt 1 must not alter attempt 2 active state');
    assert(!track2.isStopped, 'Attempt 2 track must not be stopped by belated attempt 1');
    assert(!context2.isClosed, 'Attempt 2 context must not be closed by belated attempt 1');

    manager.stop();
    assert(track2.isStopped, 'Attempt 2 track must be stopped by normal stop()');
    console.log('   Overlapping attempts verified: old attempt cannot destroy newer attempt resources.');
  }

  // Set up prototype spies on PcmAudioConverterImpl to verify tail flushing / discarding
  const probeConverter = createPcmConverter(48000);
  const converterProto = Object.getPrototypeOf(probeConverter);
  probeConverter.dispose();

  const origFinish = converterProto.finish;
  const origDispose = converterProto.dispose;

  let finishCallCount = 0;
  let disposeCallCount = 0;

  converterProto.finish = function (...args) {
    finishCallCount++;
    return origFinish.apply(this, args);
  };

  converterProto.dispose = function (...args) {
    disposeCallCount++;
    return origDispose.apply(this, args);
  };

  try {
    // Test 5: Normal Stop flushes final tail and preserves session metrics in idle state
    console.log('5. Testing normal Stop flushes final tail and preserves session metrics...');
    {
      let portHandler;
      class WorkletWithPort extends MockAudioWorkletNode {
        constructor() {
          super();
          this.port = {
            postMessage: () => {},
            set onmessage(fn) {
              portHandler = fn;
            },
            get onmessage() {
              return portHandler;
            },
          };
        }
      }

      setupGlobalMocks({ AudioWorkletNode: WorkletWithPort });

      let latestStats = null;
      const manager = new PcmConversionManager({
        onStateChange: () => {},
        onStatisticsChange: (s) => (latestStats = s),
        onError: () => {},
      });

      await manager.start();
      assert(manager.getState() === 'active', 'Manager must be active');

      // Feed a 2048-sample block through the worklet port at 48000 Hz (3:1 decimation)
      const blockBuffer = new Float32Array(2048).fill(0.1).buffer;
      portHandler({
        data: {
          type: 'block',
          attemptId: 1,
          buffer: blockBuffer,
        },
      });

      // Record metrics immediately before normal Stop:
      // Ingesting 2048 samples at 48 kHz produces 675 resampled samples -> exactly 2 full 320-sample chunks
      // (640 frames / 1280 bytes), leaving exactly 35 samples in converter pending queue.
      const statsBefore = { ...latestStats };
      assert(statsBefore.inputSampleFrames === 2048, `Expected 2048 input frames before stop, got ${statsBefore.inputSampleFrames}`);
      assert(statsBefore.outputSampleFrames === 640, `Expected 640 output frames before stop, got ${statsBefore.outputSampleFrames}`);
      assert(statsBefore.chunksProduced === 2, `Expected 2 chunks produced before stop, got ${statsBefore.chunksProduced}`);
      assert(statsBefore.bytesProduced === 1280, `Expected 1280 bytes produced before stop, got ${statsBefore.bytesProduced}`);

      finishCallCount = 0;
      disposeCallCount = 0;

      // Normal Stop: flushes final tail chunk from converter via finish(), captures stats, then calls dispose()
      manager.stop();
      assert(manager.getState() === 'idle', 'Manager must be idle after stop');

      const statsAfter = { ...latestStats };

      // Assert that finish() was called exactly once to flush the tail
      assert(finishCallCount === 1, `Expected finish() to be called exactly once during normal Stop, got ${finishCallCount}`);
      assert(disposeCallCount >= 1, `Expected dispose() to be called during normal Stop cleanup, got ${disposeCallCount}`);

      // Assert exact valid tail contribution:
      // Tail flush flushes 24 zero samples -> 8 additional samples produced (total 683 output frames = round(2048 / 3)).
      // Pending samples: 35 + 8 = 43 samples.
      // Emits exactly 1 frame-aligned tail chunk of 43 samples (86 bytes).
      const deltaFrames = statsAfter.outputSampleFrames - statsBefore.outputSampleFrames;
      const deltaChunks = statsAfter.chunksProduced - statsBefore.chunksProduced;
      const deltaBytes = statsAfter.bytesProduced - statsBefore.bytesProduced;

      assert(deltaFrames === 43, `Expected exactly +43 tail output frames, got ${deltaFrames}`);
      assert(deltaChunks === 1, `Expected exactly +1 tail chunk, got ${deltaChunks}`);
      assert(deltaBytes === 86, `Expected exactly +86 tail bytes (43 * 2), got ${deltaBytes}`);
      assert(deltaBytes % 2 === 0, `Tail bytes must be 2-byte frame aligned, got ${deltaBytes}`);

      // Metrics MUST be preserved in idle state after normal stop
      assert(
        statsAfter.inputSampleFrames === 2048,
        `Expected preserved 2048 input frames in idle, got ${statsAfter.inputSampleFrames}`
      );
      assert(
        statsAfter.outputSampleFrames === 683,
        `Expected preserved 683 output frames in idle, got ${statsAfter.outputSampleFrames}`
      );
      assert(
        statsAfter.chunksProduced === 3,
        `Expected preserved 3 chunks in idle, got ${statsAfter.chunksProduced}`
      );
      assert(
        statsAfter.bytesProduced === 1366,
        `Expected preserved 1366 bytes in idle, got ${statsAfter.bytesProduced}`
      );
      assert(
        statsAfter.observation.includes('preserved'),
        `Observation must indicate preserved metrics, got: ${statsAfter.observation}`
      );
      console.log('   Normal Stop verified: final tail flushed (+43 frames, +1 chunk, +86 bytes) and session metrics preserved in idle state.');

      // Test 6: New start attempt resets prior session metrics
      console.log('6. Testing new start attempt resets prior session metrics...');
      const startPromise = manager.start();
      // Immediately after start(), stats must be reset to 0
      assert(
        latestStats.inputSampleFrames === 0,
        `New attempt must reset inputSampleFrames to 0, got ${latestStats.inputSampleFrames}`
      );
      assert(
        latestStats.chunksProduced === 0,
        `New attempt must reset chunksProduced to 0, got ${latestStats.chunksProduced}`
      );
      await startPromise;
      manager.stop();
      console.log('   New session metrics reset verified.');
    }

    // Test 7: Error abort discards pending tail without flushing
    console.log('7. Testing error abort discards pending tail without flushing...');
    {
      let portHandler;
      class WorkletWithPort extends MockAudioWorkletNode {
        constructor() {
          super();
          this.port = {
            postMessage: () => {},
            set onmessage(fn) {
              portHandler = fn;
            },
            get onmessage() {
              return portHandler;
            },
          };
        }
      }

      setupGlobalMocks({ AudioWorkletNode: WorkletWithPort });

      // Sub-case 7a: Worklet Buffer Pool Overrun Abort
      console.log('   7a. Testing worklet buffer pool overrun abort...');
      let latestStats = null;
      let reportedError = null;
      const manager = new PcmConversionManager({
        onStateChange: () => {},
        onStatisticsChange: (s) => (latestStats = s),
        onError: (err) => (reportedError = err),
      });

      await manager.start();

      // Ingest 2048 frames of audio to establish an active pipeline with a pending partial tail (35 frames)
      const blockBuffer = new Float32Array(2048).fill(0.1).buffer;
      portHandler({
        data: {
          type: 'block',
          attemptId: 1,
          buffer: blockBuffer,
        },
      });

      assert(latestStats.inputSampleFrames === 2048, `Expected 2048 input frames before overrun, got ${latestStats.inputSampleFrames}`);
      assert(latestStats.outputSampleFrames === 640, `Expected 640 output frames before overrun, got ${latestStats.outputSampleFrames}`);
      assert(latestStats.chunksProduced === 2, `Expected 2 chunks produced before overrun, got ${latestStats.chunksProduced}`);
      assert(latestStats.bytesProduced === 1280, `Expected 1280 bytes produced before overrun, got ${latestStats.bytesProduced}`);

      finishCallCount = 0;
      disposeCallCount = 0;

      // Trigger overrun error from worklet
      portHandler({
        data: {
          type: 'overrun',
          attemptId: 1,
          message: 'Buffer pool exhausted under simulated backpressure.',
        },
      });

      assert(manager.getState() === 'error', `Expected state error, got ${manager.getState()}`);
      assert(reportedError && reportedError.code === 'OVERRUN', `Expected OVERRUN error, got ${reportedError?.code}`);
      // Assert finish() was NEVER called: pending tail MUST be discarded, not flushed
      assert(finishCallCount === 0, `finish() must NEVER be called during overrun abort, got ${finishCallCount} calls`);
      assert(disposeCallCount >= 1, `dispose() must be called to release converter and discard pending tail, got ${disposeCallCount} calls`);
      // Assert metrics are reset to 0 (no tail chunk emitted)
      assert(
        latestStats.inputSampleFrames === 0,
        `On error abort, frames must be 0 (tail discarded), got ${latestStats.inputSampleFrames}`
      );
      assert(
        latestStats.outputSampleFrames === 0,
        `On error abort, output frames must be 0 (no tail chunk emitted), got ${latestStats.outputSampleFrames}`
      );
      assert(
        latestStats.chunksProduced === 0,
        `On error abort, chunks must be 0 (tail discarded), got ${latestStats.chunksProduced}`
      );
      assert(
        latestStats.bytesProduced === 0,
        `On error abort, bytes must be 0 (tail discarded), got ${latestStats.bytesProduced}`
      );
      console.log('   Overrun abort verified: finish() not called, pending tail discarded, resources disposed.');

      // Sub-case 7b: Audio Conversion Failure Abort (e.g. non-finite audio samples)
      console.log('   7b. Testing audio conversion failure abort...');
      let convStats = null;
      let reportedConvError = null;
      const convManager = new PcmConversionManager({
        onStateChange: () => {},
        onStatisticsChange: (s) => (convStats = s),
        onError: (err) => (reportedConvError = err),
      });

      await convManager.start();

      // Ingest valid audio leaving a pending partial tail (35 frames)
      const validBuffer = new Float32Array(2048).fill(0.1).buffer;
      portHandler({
        data: {
          type: 'block',
          attemptId: 1,
          buffer: validBuffer,
        },
      });

      assert(convStats.inputSampleFrames === 2048, `Expected 2048 input frames before conv error, got ${convStats.inputSampleFrames}`);
      assert(convStats.outputSampleFrames === 640, `Expected 640 output frames before conv error, got ${convStats.outputSampleFrames}`);
      assert(convStats.chunksProduced === 2, `Expected 2 chunks produced before conv error, got ${convStats.chunksProduced}`);

      finishCallCount = 0;
      disposeCallCount = 0;

      // Feed a block containing non-finite sample (NaN) which throws inside converter.push()
      const nanBuffer = new Float32Array(2048).fill(NaN).buffer;
      portHandler({
        data: {
          type: 'block',
          attemptId: 1,
          buffer: nanBuffer,
        },
      });

      assert(convManager.getState() === 'error', `Expected state error, got ${convManager.getState()}`);
      assert(reportedConvError && reportedConvError.code === 'CONVERSION_FAILED', `Expected CONVERSION_FAILED, got ${reportedConvError?.code}`);
      // Assert finish() was NEVER called: pending tail discarded
      assert(finishCallCount === 0, `finish() must NEVER be called during conversion failure abort, got ${finishCallCount} calls`);
      assert(disposeCallCount >= 1, `dispose() must be called to release converter on failure, got ${disposeCallCount} calls`);
      // Assert metrics cleared
      assert(
        convStats.inputSampleFrames === 0,
        `On conversion failure, input frames must be 0, got ${convStats.inputSampleFrames}`
      );
      assert(
        convStats.outputSampleFrames === 0,
        `On conversion failure, output frames must be 0, got ${convStats.outputSampleFrames}`
      );
      assert(
        convStats.chunksProduced === 0,
        `On conversion failure, chunks must be 0, got ${convStats.chunksProduced}`
      );
      assert(
        convStats.bytesProduced === 0,
        `On conversion failure, bytes must be 0, got ${convStats.bytesProduced}`
      );
      console.log('   Conversion failure abort verified: finish() not called, pending tail discarded, resources disposed.');
    }
  } finally {
    // Restore original prototype methods
    converterProto.finish = origFinish;
    converterProto.dispose = origDispose;
  }

  console.log('\nAll PcmConversionManager lifecycle and ownership tests PASSED successfully!\n');
}

runLifecycleTests().catch((err) => {
  console.error('\nLifecycle test FAILED:', err);
  process.exit(1);
});
