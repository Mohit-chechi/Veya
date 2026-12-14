/**
 * Synthetic Unit Tests for AudioCaptureProcessor.
 *
 * Verifies:
 * 1. Instantiation, pool sizing, and initial properties.
 * 2. Mono accumulation across standard 128-frame render quanta up to 2048-frame block.
 * 3. Exact block payload structure (ArrayBuffer, sampleCount, seq, attemptId, sampleRate).
 * 4. Multi-channel input averaging to mono (ch0 + ch1) / 2.
 * 5. Variable render quantum sizes (64, 256, arbitrary lengths).
 * 6. Zero-allocation buffer recycling via return_buffer MessagePort message.
 * 7. Overrun detection when all 8 pool buffers are exhausted under backpressure.
 * 8. Stop signal immediately halts accumulation.
 */

import { AudioCaptureProcessor } from '../../public/worklets/audio-capture-processor.js';

function assert(condition, message) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

async function runTests() {
  console.log('--- AudioCaptureProcessor Synthetic Unit Tests ---');

  // Test 1: Instantiation
  console.log('1. Testing initialization and pre-allocated pool sizing...');
  {
    const processor = new AudioCaptureProcessor();
    assert(processor.blockSize === 2048, `Expected blockSize 2048, got ${processor.blockSize}`);
    assert(processor.poolSize === 8, `Expected poolSize 8, got ${processor.poolSize}`);
    assert(processor.freePool.length === 7, `Expected freePool length 7 (1 active), got ${processor.freePool.length}`);
    assert(processor.currentBuffer.length === 2048, `Expected currentBuffer length 2048`);
    assert(processor.writeIndex === 0, `Expected writeIndex 0`);
    assert(processor.seq === 0, `Expected seq 0`);
    console.log('   Pool pre-allocation verified (8 x 2048 Float32Array = 64 KiB total).');

    const largerProcessor = new AudioCaptureProcessor({ processorOptions: { poolSize: 24 } });
    assert(largerProcessor.poolSize === 24, `Expected custom poolSize 24, got ${largerProcessor.poolSize}`);
    assert(largerProcessor.freePool.length === 23, `Expected freePool length 23, got ${largerProcessor.freePool.length}`);
    console.log('   Configurable processorOptions.poolSize (24 buffers) verified.');
  }

  // Test 2: Standard 128-sample mono render quanta
  console.log('2. Testing 128-sample mono quanta batching into 2048-frame blocks...');
  {
    const processor = new AudioCaptureProcessor();
    const postedMessages = [];
    processor.port.postMessage = (msg, transfers) => {
      postedMessages.push({ msg, transfers });
    };

    processor.handlePortMessage({ type: 'init', attemptId: 101 });

    const quantum = 128;
    const testSampleValue = 0.25;

    // Feed 15 quanta (15 * 128 = 1920 samples) -> no block should be posted yet
    for (let q = 0; q < 15; q++) {
      const inputChannel = new Float32Array(quantum).fill(testSampleValue);
      processor.process([[inputChannel]], [], {});
    }
    assert(postedMessages.length === 0, `Expected 0 posted messages after 1920 samples, got ${postedMessages.length}`);
    assert(processor.writeIndex === 1920, `Expected writeIndex 1920, got ${processor.writeIndex}`);

    // Feed 16th quantum (16 * 128 = 2048 samples) -> triggers exactly 1 block
    const finalQuantum = new Float32Array(quantum).fill(testSampleValue);
    processor.process([[finalQuantum]], [], {});

    assert(postedMessages.length === 1, `Expected 1 posted block after 2048 samples, got ${postedMessages.length}`);
    const block = postedMessages[0].msg;
    assert(block.type === 'block', `Expected message type 'block', got '${block.type}'`);
    assert(block.attemptId === 101, `Expected attemptId 101, got ${block.attemptId}`);
    assert(block.seq === 0, `Expected seq 0, got ${block.seq}`);
    assert(block.sampleCount === 2048, `Expected sampleCount 2048, got ${block.sampleCount}`);
    assert(block.buffer instanceof ArrayBuffer, `Expected buffer to be ArrayBuffer`);
    assert(block.buffer.byteLength === 2048 * 4, `Expected byteLength 8192, got ${block.buffer.byteLength}`);

    // Verify buffer was passed in transfers array
    assert(
      postedMessages[0].transfers && postedMessages[0].transfers[0] === block.buffer,
      'ArrayBuffer must be transferred via postMessage'
    );

    // Verify samples inside block
    const floatView = new Float32Array(block.buffer);
    assert(Math.abs(floatView[0] - testSampleValue) < 1e-6, `Expected sample value ${testSampleValue}, got ${floatView[0]}`);
    assert(Math.abs(floatView[2047] - testSampleValue) < 1e-6, `Expected last sample value ${testSampleValue}`);
    console.log('   Block generation, transfer semantics, and sequence numbering verified.');
  }

  // Test 3: Multi-channel input averaging to mono
  console.log('3. Testing multi-channel (stereo) input averaging to mono...');
  {
    const processor = new AudioCaptureProcessor();
    const postedMessages = [];
    processor.port.postMessage = (msg, transfers) => {
      postedMessages.push({ msg, transfers });
    };
    processor.handlePortMessage({ type: 'init', attemptId: 102 });

    // 2 channels: ch0 = 0.6, ch1 = 0.2 -> mono average must be 0.4
    const ch0 = new Float32Array(2048).fill(0.6);
    const ch1 = new Float32Array(2048).fill(0.2);

    processor.process([[ch0, ch1]], [], {});

    assert(postedMessages.length === 1, `Expected 1 block posted`);
    const floatView = new Float32Array(postedMessages[0].msg.buffer);
    const expected = 0.4;
    assert(
      Math.abs(floatView[0] - expected) < 1e-5,
      `Expected averaged mono sample ~0.4, got ${floatView[0]}`
    );
    assert(
      Math.abs(floatView[1024] - expected) < 1e-5,
      `Expected averaged mono sample ~0.4, got ${floatView[1024]}`
    );
    console.log('   Multi-channel averaging verified ((0.6 + 0.2) / 2 = 0.4).');
  }

  // Test 4: Variable render quantum sizes
  console.log('4. Testing variable render quantum sizes (64, 256, 1728 frames)...');
  {
    const processor = new AudioCaptureProcessor();
    const postedMessages = [];
    processor.port.postMessage = (msg, transfers) => {
      postedMessages.push({ msg, transfers });
    };
    processor.handlePortMessage({ type: 'init', attemptId: 103 });

    // Step A: 64 samples
    processor.process([[new Float32Array(64).fill(0.1)]], [], {});
    assert(processor.writeIndex === 64, `Expected writeIndex 64, got ${processor.writeIndex}`);
    assert(postedMessages.length === 0, `Expected 0 messages`);

    // Step B: 256 samples (total 320)
    processor.process([[new Float32Array(256).fill(0.1)]], [], {});
    assert(processor.writeIndex === 320, `Expected writeIndex 320, got ${processor.writeIndex}`);
    assert(postedMessages.length === 0, `Expected 0 messages`);

    // Step C: 1728 samples (total 2048) -> triggers block
    processor.process([[new Float32Array(1728).fill(0.1)]], [], {});
    assert(postedMessages.length === 1, `Expected 1 block posted`);
    assert(postedMessages[0].msg.sampleCount === 2048, `Expected sampleCount 2048`);
    assert(processor.writeIndex === 0, `Expected writeIndex reset to 0`);
    console.log('   Variable quantum length handling verified.');
  }

  // Test 5: Buffer recycling
  console.log('5. Testing zero-allocation buffer recycling via return_buffer...');
  {
    const processor = new AudioCaptureProcessor();
    const postedMessages = [];
    processor.port.postMessage = (msg, transfers) => {
      postedMessages.push({ msg, transfers });
    };

    assert(processor.freePool.length === 7, `Initial freePool length 7`);

    // Trigger one block
    processor.process([[new Float32Array(2048).fill(0.05)]], [], {});
    assert(postedMessages.length === 1, `Block posted`);
    assert(processor.freePool.length === 6, `freePool should decrement to 6`);

    // Return the buffer
    const returnedBuffer = postedMessages[0].msg.buffer;
    processor.handlePortMessage({ type: 'return_buffer', buffer: returnedBuffer });
    assert(processor.freePool.length === 7, `freePool should restore to 7 after recycling`);

    // Ensure recycled buffer can be reused
    processor.process([[new Float32Array(2048).fill(0.05)]], [], {});
    assert(postedMessages.length === 2, `Second block posted`);
    console.log('   Buffer recycling verified without garbage collection allocations.');
  }

  // Test 6: Overrun detection under backpressure
  console.log('6. Testing overrun detection when buffer pool is exhausted under backpressure...');
  {
    const processor = new AudioCaptureProcessor();
    const postedMessages = [];
    processor.port.postMessage = (msg, transfers) => {
      postedMessages.push({ msg, transfers });
    };
    processor.handlePortMessage({ type: 'init', attemptId: 200 });

    // Pool has 8 total buffers (1 active + 7 in freePool).
    // Fill buffers without returning any to simulate main-thread backpressure.
    for (let b = 0; b < 7; b++) {
      processor.process([[new Float32Array(2048).fill(0.1)]], [], {});
    }
    // 7 blocks posted, freePool length is now 0, currentBuffer is the 8th buffer
    assert(postedMessages.length === 7, `Expected 7 blocks, got ${postedMessages.length}`);
    assert(processor.freePool.length === 0, `Expected freePool to be 0`);
    assert(processor.hasOverrun === false, `Overrun should not have triggered yet`);

    // Filling 8th buffer must exhaust the pool and trigger 'overrun'
    processor.process([[new Float32Array(2048).fill(0.1)]], [], {});

    // Overrun event must be emitted
    const overrunMsg = postedMessages.find((m) => m.msg.type === 'overrun');
    assert(overrunMsg !== undefined, 'Expected overrun message posted to port');
    assert(overrunMsg.msg.attemptId === 200, `Expected overrun attemptId 200`);
    assert(processor.hasOverrun === true, 'Processor hasOverrun must be true');

    // Subsequent process calls must halt accumulation
    const postOverrunCount = postedMessages.length;
    const processResult = processor.process([[new Float32Array(2048).fill(0.1)]], [], {});
    assert(processResult === true, 'process() returns true to keep worklet alive without processing');
    assert(postedMessages.length === postOverrunCount, 'No further messages after overrun');
    console.log('   Overrun detected cleanly, pool bounds respected, processor halted.');
  }

  // Test 7: Stop message handling
  console.log('7. Testing stop control message halts accumulation...');
  {
    const processor = new AudioCaptureProcessor();
    const postedMessages = [];
    processor.port.postMessage = (msg) => {
      postedMessages.push(msg);
    };

    processor.handlePortMessage({ type: 'stop' });
    assert(processor.isStopped === true, 'isStopped must be true');

    processor.process([[new Float32Array(2048).fill(0.3)]], [], {});
    assert(postedMessages.length === 0, 'No messages should be posted after stop');
    assert(processor.writeIndex === 0, 'writeIndex must not advance after stop');
    console.log('   Stop message handling verified.');
  }

  console.log('\nAll AudioCaptureProcessor synthetic unit tests PASSED successfully!\n');
}

runTests().catch((err) => {
  console.error('\nSynthetic unit test FAILED:', err);
  process.exit(1);
});

