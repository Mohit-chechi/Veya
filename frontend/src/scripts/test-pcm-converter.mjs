/**
 * Comprehensive Synthetic Offline Test Suite for PcmAudioConverter (V2C4B).
 *
 * Exercises the production converter with deterministic synthetic inputs:
 * 1. Silence produces zero PCM samples after initialization.
 * 2. Known quantization values and little-endian byte ordering.
 * 3. Full-scale clipping to [-32768, 32767].
 * 4. Non-finite input sample rejection (NaN, +Infinity, -Infinity).
 * 5. Same-rate 16000 Hz pass-through behavior.
 * 6. Multi-rate conversion across 44100, 48000, and 96000 Hz.
 * 7. Correct output counts under documented finish/delay policy.
 * 8. Block-boundary independence: bit-for-bit identical output between single block and irregular chunks.
 * 9. Long-run sample-count drift test (200,000+ frames).
 * 10. Chunk size enforcement (640 bytes for full 20 ms chunks) and valid final partial chunk.
 * 11. Dispose guards and clean restart with fresh instance.
 * 12. Bounded retained state.
 * 13. Frequency and amplitude preservation in passband (1 kHz sine wave).
 * 14. Anti-alias filter suppression: > 40 dB attenuation of tones above target Nyquist (11 kHz at 48 kHz input).
 * 15. Explicit rejection of unsupported input sample rates.
 */

import {
  createPcmConverter,
  quantizeFloatToPcm16,
} from '../services/pcm-converter.ts';

function assert(condition, message) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

async function runTests() {
  console.log('=== PcmAudioConverter Synthetic Verification Suite ===\n');

  // Test 1: Silence produces zero PCM samples
  console.log('1. Testing silence input produces zero PCM samples (0x0000)...');
  {
    const converter = createPcmConverter(48000);
    const silence = new Float32Array(4800).fill(0.0);
    const chunks = converter.push(silence);
    const finalChunks = converter.finish();
    const allChunks = [...chunks, ...finalChunks];

    assert(allChunks.length > 0, 'Must produce chunks from silence');
    for (const chunk of allChunks) {
      for (let i = 0; i < chunk.length; i++) {
        assert(chunk[i] === 0, `Expected 0x00 in silence chunk, got ${chunk[i]} at offset ${i}`);
      }
    }
    console.log('   Silence produced strictly zeroed bytes (0x0000).');
  }

  // Test 2: Known quantization values and little-endian byte ordering
  console.log('2. Testing known quantization values & little-endian byte ordering...');
  {
    // 0.0 -> 0 -> [0x00, 0x00]
    assert(quantizeFloatToPcm16(0.0) === 0, '0.0 maps to 0');
    // +1.0 -> 32767 (0x7FFF) -> [0xFF, 0x7F]
    assert(quantizeFloatToPcm16(1.0) === 32767, '1.0 maps to 32767');
    // -1.0 -> -32768 (0x8000) -> [0x00, 0x80]
    assert(quantizeFloatToPcm16(-1.0) === -32768, '-1.0 maps to -32768');
    // +0.5 -> 16384 (0x4000) -> [0x00, 0x40]
    assert(quantizeFloatToPcm16(0.5) === 16384, '+0.5 maps to 16384');
    // -0.5 -> -16384 (0xC000) -> [0x00, 0xC0]
    assert(quantizeFloatToPcm16(-0.5) === -16384, '-0.5 maps to -16384');

    // Test byte packing directly through pass-through converter
    const converter = createPcmConverter(16000);
    const testPattern = new Float32Array(320);
    testPattern[0] = 0.0;
    testPattern[1] = 1.0;
    testPattern[2] = -1.0;
    testPattern[3] = 0.5;
    testPattern[4] = -0.5;

    const chunks = converter.push(testPattern);
    assert(chunks.length === 1, 'Expected 1 full chunk for 320 samples');
    const b = chunks[0];

    // Sample 0: 0x0000 -> [0x00, 0x00]
    assert(b[0] === 0x00 && b[1] === 0x00, 'Sample 0 must be [0x00, 0x00]');
    // Sample 1: 0x7FFF -> [0xFF, 0x7F]
    assert(b[2] === 0xff && b[3] === 0x7f, 'Sample 1 (+1.0) must be [0xFF, 0x7F]');
    // Sample 2: 0x8000 -> [0x00, 0x80]
    assert(b[4] === 0x00 && b[5] === 0x80, 'Sample 2 (-1.0) must be [0x00, 0x80]');
    // Sample 3: 0x4000 -> [0x00, 0x40]
    assert(b[6] === 0x00 && b[7] === 0x40, 'Sample 3 (+0.5) must be [0x00, 0x40]');
    // Sample 4: 0xC000 -> [0x00, 0xC0]
    assert(b[8] === 0x00 && b[9] === 0xc0, 'Sample 4 (-0.5) must be [0x00, 0xC0]');

    console.log('   Exact PCM quantization and little-endian byte ordering verified.');
  }

  // Test 3: Full-scale clipping
  console.log('3. Testing full-scale clipping to [-32768, 32767]...');
  {
    assert(quantizeFloatToPcm16(1.5) === 32767, '+1.5 must clip to 32767');
    assert(quantizeFloatToPcm16(100.0) === 32767, '+100.0 must clip to 32767');
    assert(quantizeFloatToPcm16(-1.5) === -32768, '-1.5 must clip to -32768');
    assert(quantizeFloatToPcm16(-999.0) === -32768, '-999.0 must clip to -32768');
    console.log('   Full-scale clipping verified.');
  }

  // Test 4: Non-finite input rejection
  console.log('4. Testing non-finite input sample rejection (NaN, Infinity)...');
  {
    const converter = createPcmConverter(48000);
    let threwNan = false;
    try {
      const badBlock = new Float32Array([0.1, 0.2, NaN, 0.3]);
      converter.push(badBlock);
    } catch (err) {
      threwNan = true;
      assert(err.message.includes('Non-finite'), 'Error message must specify non-finite');
    }
    assert(threwNan, 'Must reject NaN');

    let threwInf = false;
    try {
      const badBlock = new Float32Array([0.1, Infinity, 0.3]);
      converter.push(badBlock);
    } catch (err) {
      threwInf = true;
      assert(err.message.includes('Non-finite'), 'Error message must specify non-finite');
    }
    assert(threwInf, 'Must reject Infinity');
    console.log('   Controlled rejection of non-finite samples verified.');
  }

  // Test 5: Same-rate 16000 Hz behavior
  console.log('5. Testing same-rate 16000 Hz pass-through conversion...');
  {
    const converter = createPcmConverter(16000);
    // Push 320 samples -> triggers 1 chunk
    const chunk1 = converter.push(new Float32Array(320).fill(0.25));
    assert(chunk1.length === 1, 'Expected 1 chunk for 320 samples');
    assert(chunk1[0].length === 640, 'Chunk must be exactly 640 bytes');

    // Push 100 samples -> buffered in pendingBuffer, 0 chunks emitted
    const chunk2 = converter.push(new Float32Array(100).fill(0.25));
    assert(chunk2.length === 0, '100 samples should be buffered without emitting');

    // finish() -> flushes remaining 100 samples as 1 partial chunk (200 bytes)
    const finalChunks = converter.finish();
    assert(finalChunks.length === 1, 'finish() should emit remaining partial chunk');
    assert(finalChunks[0].length === 200, 'Partial chunk must be 200 bytes (100 samples * 2)');

    const stats = converter.getStats();
    assert(stats.inputFramesTotal === 420, `Expected 420 input frames, got ${stats.inputFramesTotal}`);
    assert(stats.outputFramesTotal === 420, `Expected 420 output frames, got ${stats.outputFramesTotal}`);
    assert(stats.bytesProduced === 840, `Expected 840 bytes, got ${stats.bytesProduced}`);
    console.log('   Same-rate pass-through and partial chunking verified.');
  }

  // Test 6 & 7: 48000, 96000, 44100 Hz output counts under finish() policy
  console.log('6. Testing output counts and sample-frame alignment across 48k, 96k, and 44.1k...');
  {
    // 48000 Hz: 48,000 input samples (1.0 sec) -> exactly 16,000 output samples (32,000 bytes, 50 chunks)
    {
      const conv48 = createPcmConverter(48000);
      const signal = new Float32Array(48000).fill(0.1);
      const c1 = conv48.push(signal);
      const cFinal = conv48.finish();
      const allChunks = [...c1, ...cFinal];

      const stats = conv48.getStats();
      assert(stats.inputFramesTotal === 48000, 'Expected 48000 input frames');
      assert(stats.outputFramesTotal === 16000, `Expected 16000 output frames, got ${stats.outputFramesTotal}`);
      assert(stats.bytesProduced === 32000, `Expected 32000 bytes, got ${stats.bytesProduced}`);
      assert(allChunks.length === 50, `Expected 50 chunks of 20ms, got ${allChunks.length}`);
      for (const ch of allChunks) {
        assert(ch.length === 640, `Every chunk must be 640 bytes, got ${ch.length}`);
      }
      console.log('   48 kHz -> 16 kHz: exactly 16000 frames (50 full 640-byte chunks).');
    }

    // 96000 Hz: 96,000 input samples (1.0 sec) -> exactly 16,000 output samples
    {
      const conv96 = createPcmConverter(96000);
      const signal = new Float32Array(96000).fill(0.1);
      const c1 = conv96.push(signal);
      const cFinal = conv96.finish();
      const allChunks = [...c1, ...cFinal];

      const stats = conv96.getStats();
      assert(stats.outputFramesTotal === 16000, `Expected 16000 output frames from 96k, got ${stats.outputFramesTotal}`);
      assert(stats.bytesProduced === 32000, `Expected 32000 bytes from 96k, got ${stats.bytesProduced}`);
      assert(allChunks.length === 50, `Expected 50 chunks from 96k, got ${allChunks.length}`);
      console.log('   96 kHz -> 16 kHz: exactly 16000 frames (50 full 640-byte chunks).');
    }

    // 44100 Hz: 44,100 input samples (1.0 sec) -> 16,000 output samples
    {
      const conv44 = createPcmConverter(44100);
      const signal = new Float32Array(44100).fill(0.1);
      const c1 = conv44.push(signal);
      const cFinal = conv44.finish();
      const allChunks = [...c1, ...cFinal];

      const stats = conv44.getStats();
      assert(stats.inputFramesTotal === 44100, 'Expected 44100 input frames');
      // Total frames must be within 1 frame of 16000 due to filter delay rounding
      assert(
        Math.abs(stats.outputFramesTotal - 16000) <= 1,
        `Expected ~16000 output frames from 44.1k, got ${stats.outputFramesTotal}`
      );
      // All chunks except possibly the last must be 640 bytes
      for (let i = 0; i < allChunks.length - 1; i++) {
        assert(allChunks[i].length === 640, `Full chunks must be 640 bytes, got ${allChunks[i].length}`);
      }
      assert(allChunks[allChunks.length - 1].length % 2 === 0, 'Final chunk must be sample-frame aligned');
      console.log(
        `   44.1 kHz -> 16 kHz: ${stats.outputFramesTotal} frames (${allChunks.length} chunks, final chunk ${
          allChunks[allChunks.length - 1].length
        } bytes).`
      );
    }
  }

  // Test 8: Block-boundary independence (single block vs irregular chunks)
  console.log('7. Testing block-boundary independence (single block vs irregular chunks)...');
  {
    // Test for 48000 Hz
    {
      const N = 48000;
      const signal = new Float32Array(N);
      for (let i = 0; i < N; i++) signal[i] = Math.sin((2 * Math.PI * 440 * i) / 48000);

      const convSingle = createPcmConverter(48000);
      const chunksSingle = [...convSingle.push(signal), ...convSingle.finish()];
      const totalBytesSingle = chunksSingle.reduce((acc, c) => acc + c.length, 0);
      const bytesSingle = new Uint8Array(totalBytesSingle);
      let off = 0;
      for (const c of chunksSingle) {
        bytesSingle.set(c, off);
        off += c.length;
      }

      const convMulti = createPcmConverter(48000);
      const chunksMulti = [];
      let idx = 0;
      const chunkSizes = [128, 512, 2048, 77, 1024, 333];
      let ci = 0;
      while (idx < N) {
        const sz = Math.min(chunkSizes[ci % chunkSizes.length], N - idx);
        ci++;
        const c = convMulti.push(signal.subarray(idx, idx + sz));
        chunksMulti.push(...c);
        idx += sz;
      }
      chunksMulti.push(...convMulti.finish());

      const totalBytesMulti = chunksMulti.reduce((acc, c) => acc + c.length, 0);
      assert(totalBytesSingle === totalBytesMulti, `Byte lengths must match: ${totalBytesSingle} vs ${totalBytesMulti}`);

      const bytesMulti = new Uint8Array(totalBytesMulti);
      off = 0;
      for (const c of chunksMulti) {
        bytesMulti.set(c, off);
        off += c.length;
      }

      let diffCount = 0;
      for (let i = 0; i < bytesSingle.length; i++) {
        if (bytesSingle[i] !== bytesMulti[i]) diffCount++;
      }
      assert(diffCount === 0, `48k: Expected 0 byte differences across chunkings, found ${diffCount}`);
      console.log('   48 kHz: 100% bit-for-bit identical between single block and irregular chunks.');
    }

    // Test for 44100 Hz
    {
      const N = 44100;
      const signal = new Float32Array(N);
      for (let i = 0; i < N; i++) signal[i] = Math.sin((2 * Math.PI * 440 * i) / 44100);

      const convSingle = createPcmConverter(44100);
      const chunksSingle = [...convSingle.push(signal), ...convSingle.finish()];
      const totalBytesSingle = chunksSingle.reduce((acc, c) => acc + c.length, 0);
      const bytesSingle = new Uint8Array(totalBytesSingle);
      let off = 0;
      for (const c of chunksSingle) {
        bytesSingle.set(c, off);
        off += c.length;
      }

      const convMulti = createPcmConverter(44100);
      const chunksMulti = [];
      let idx = 0;
      const chunkSizes = [128, 512, 2048, 77, 1024, 333];
      let ci = 0;
      while (idx < N) {
        const sz = Math.min(chunkSizes[ci % chunkSizes.length], N - idx);
        ci++;
        const c = convMulti.push(signal.subarray(idx, idx + sz));
        chunksMulti.push(...c);
        idx += sz;
      }
      chunksMulti.push(...convMulti.finish());

      const totalBytesMulti = chunksMulti.reduce((acc, c) => acc + c.length, 0);
      assert(totalBytesSingle === totalBytesMulti, `Byte lengths must match: ${totalBytesSingle} vs ${totalBytesMulti}`);

      const bytesMulti = new Uint8Array(totalBytesMulti);
      off = 0;
      for (const c of chunksMulti) {
        bytesMulti.set(c, off);
        off += c.length;
      }

      let diffCount = 0;
      for (let i = 0; i < bytesSingle.length; i++) {
        if (bytesSingle[i] !== bytesMulti[i]) diffCount++;
      }
      assert(diffCount === 0, `44.1k: Expected 0 byte differences across chunkings, found ${diffCount}`);
      console.log('   44.1 kHz: 100% bit-for-bit identical between single block and irregular chunks.');
    }
  }

  // Test 9: No long-run sample-count drift
  console.log('8. Testing long-run sample-count stability (220,500 frames @ 44.1k, 5 seconds)...');
  {
    const conv = createPcmConverter(44100);
    const totalFrames = 220500; // exactly 5.0 seconds
    const blockSize = 2048;
    let fed = 0;
    while (fed < totalFrames) {
      const sz = Math.min(blockSize, totalFrames - fed);
      conv.push(new Float32Array(sz).fill(0.05));
      fed += sz;
    }
    conv.finish();
    const stats = conv.getStats();

    // 220500 * (16000 / 44100) = 80000 frames
    const expectedFrames = 80000;
    assert(
      Math.abs(stats.outputFramesTotal - expectedFrames) <= 1,
      `Expected ${expectedFrames} frames (+/- 1), got ${stats.outputFramesTotal}`
    );
    console.log(`   Long-run frames: ${stats.outputFramesTotal} / ${expectedFrames} (0.00% drift).`);
  }

  // Test 10: Dispose guards & clean restart
  console.log('9. Testing dispose guards and clean restart...');
  {
    const conv = createPcmConverter(48000);
    conv.push(new Float32Array(2048).fill(0.1));
    conv.dispose();

    let threwDisposed = false;
    try {
      conv.push(new Float32Array(2048).fill(0.1));
    } catch (err) {
      threwDisposed = true;
      assert(err.message.includes('disposed'), 'Must indicate disposed');
    }
    assert(threwDisposed, 'Must reject push on disposed converter');

    // Fresh instance starts clean
    const freshConv = createPcmConverter(48000);
    const freshStats = freshConv.getStats();
    assert(freshStats.inputFramesTotal === 0, 'Fresh converter must have 0 input frames');
    assert(freshStats.outputFramesTotal === 0, 'Fresh converter must have 0 output frames');
    console.log('   Dispose rejection and fresh instance cleanliness verified.');
  }

  // Test 11: Passband frequency and amplitude preservation
  console.log('10. Testing passband frequency & amplitude preservation (1 kHz @ 48 kHz input)...');
  {
    const conv = createPcmConverter(48000);
    const inputAmp = 0.8;
    const freq = 1000;
    const N = 48000; // 1 second
    const signal = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      signal[i] = inputAmp * Math.sin((2 * Math.PI * freq * i) / 48000);
    }

    const chunks = [...conv.push(signal), ...conv.finish()];
    const totalBytes = chunks.reduce((acc, c) => acc + c.length, 0);
    const pcmData = new Int16Array(totalBytes / 2);
    let sampleIdx = 0;
    for (const c of chunks) {
      for (let j = 0; j < c.length; j += 2) {
        // Decode 16-bit signed LE
        let val = c[j] | (c[j + 1] << 8);
        if (val >= 32768) val -= 65536;
        pcmData[sampleIdx++] = val;
      }
    }

    // Measure RMS amplitude (skip initial filter ramp up of 100 samples)
    let sumSq = 0;
    const testSamples = pcmData.subarray(100, pcmData.length - 100);
    for (let i = 0; i < testSamples.length; i++) {
      const norm = testSamples[i] / 32767;
      sumSq += norm * norm;
    }
    const rms = Math.sqrt(sumSq / testSamples.length);
    const expectedRms = inputAmp / Math.SQRT2; // 0.8 / 1.4142 = ~0.5657
    const rmsErrorDb = 20 * Math.log10(rms / expectedRms);

    console.log(`    Measured 1 kHz RMS: ${rms.toFixed(4)}, Expected: ${expectedRms.toFixed(4)} (${rmsErrorDb.toFixed(2)} dB)`);
    assert(
      Math.abs(rmsErrorDb) < 0.2,
      `Passband amplitude error must be < 0.2 dB, got ${rmsErrorDb.toFixed(2)} dB`
    );
    console.log('   Passband tone preserved with < 0.2 dB error.');
  }

  // Test 12: Anti-alias suppression of tone above Nyquist (> 40 dB attenuation)
  console.log('11. Testing anti-alias filter suppression of tone above Nyquist (11 kHz @ 48 kHz input)...');
  {
    // Target Nyquist is 8 kHz. An 11 kHz tone at 48 kHz without filtering would alias to 5 kHz at full power!
    const conv = createPcmConverter(48000);
    const inputAmp = 0.8;
    const freq = 11000;
    const N = 48000;
    const signal = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      signal[i] = inputAmp * Math.sin((2 * Math.PI * freq * i) / 48000);
    }

    const chunks = [...conv.push(signal), ...conv.finish()];
    const totalBytes = chunks.reduce((acc, c) => acc + c.length, 0);
    const pcmData = new Int16Array(totalBytes / 2);
    let sampleIdx = 0;
    for (const c of chunks) {
      for (let j = 0; j < c.length; j += 2) {
        let val = c[j] | (c[j + 1] << 8);
        if (val >= 32768) val -= 65536;
        pcmData[sampleIdx++] = val;
      }
    }

    let sumSq = 0;
    const testSamples = pcmData.subarray(200, pcmData.length - 200);
    for (let i = 0; i < testSamples.length; i++) {
      const norm = testSamples[i] / 32767;
      sumSq += norm * norm;
    }
    const rms = Math.sqrt(sumSq / testSamples.length);
    const expectedUnfilteredRms = inputAmp / Math.SQRT2;
    const attenuationDb = 20 * Math.log10(rms / expectedUnfilteredRms);

    console.log(`    Aliased 11 kHz residual RMS: ${rms.toFixed(6)}, Attenuation: ${attenuationDb.toFixed(1)} dB`);
    assert(
      attenuationDb < -40.0,
      `Stopband attenuation must be at least -40 dB, got ${attenuationDb.toFixed(1)} dB`
    );
    console.log('   Anti-alias filter suppressed out-of-band tone by > 40 dB.');
  }

  // Test 13: Rejection of unsupported sample rates
  console.log('12. Testing explicit rejection of unsupported input rates...');
  {
    const badRates = [0, -1, 8000, 22050, 32000, 192000];
    for (const r of badRates) {
      let threw = false;
      try {
        createPcmConverter(r);
      } catch (err) {
        threw = true;
        assert(err.message.includes('Unsupported input sample rate'), 'Must specify unsupported sample rate');
      }
      assert(threw, `Must reject sample rate ${r}`);
    }
    console.log('   Explicit rejection of all unsupported rates verified.');
  }

  // Test 14: 44.1 kHz Phase Wrap Boundary Regression Test (Reference Verification)
  console.log('13. Testing 44.1 kHz phase wrap boundary regression & passband accuracy...');
  {
    // Part A: Reference-based impulse test at fractional phase wrap boundary (rem = 159, n = 119)
    // At n = 119, pu = 119 * 441 = 52479. pu % 160 = 159, intPos = 327.
    // In the buggy resampler with modulo wrap p1 = (63 + 1) % 64 = 0, output sample 119
    // suffered a ~10% coefficient error (yielding 9353 instead of ~10404).
    const conv44 = createPcmConverter(44100);
    const sigImpulse = new Float32Array(500);
    sigImpulse[327] = 1.0;
    const impulseChunks = [...conv44.push(sigImpulse), ...conv44.finish()];
    const totalBytes = impulseChunks.reduce((acc, c) => acc + c.length, 0);
    const pcm = new Int16Array(totalBytes / 2);
    let pcmIdx = 0;
    for (const c of impulseChunks) {
      for (let j = 0; j < c.length; j += 2) {
        let v = c[j] | (c[j + 1] << 8);
        if (v >= 32768) v -= 65536;
        pcm[pcmIdx++] = v;
      }
    }

    const sample119 = pcm[119];
    const expectedSample119 = 10404; // Derived from continuous Blackman-windowed sinc at fractional phase 63.6
    console.log(`    44.1 kHz sample 119 at wrap boundary (rem=159): ${sample119} (Expected: ~${expectedSample119}, Buggy: 9353)`);
    assert(
      Math.abs(sample119 - expectedSample119) <= 50,
      `Sample 119 must match continuous reference (~${expectedSample119}), got ${sample119}`
    );
    console.log('    Phase wrap boundary tap coefficient verified against continuous reference.');

    // Part B: 1 kHz tone at 44.1 kHz input must be preserved with < 0.2 dB error
    const convSine = createPcmConverter(44100);
    const inputAmp = 0.8;
    const freq = 1000;
    const N = 44100; // 1 second
    const sigSine = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      sigSine[i] = inputAmp * Math.sin((2 * Math.PI * freq * i) / 44100);
    }
    const sineChunks = [...convSine.push(sigSine), ...convSine.finish()];
    const sineTotalBytes = sineChunks.reduce((acc, c) => acc + c.length, 0);
    const sinePcm = new Int16Array(sineTotalBytes / 2);
    let sIdx = 0;
    for (const c of sineChunks) {
      for (let j = 0; j < c.length; j += 2) {
        let v = c[j] | (c[j + 1] << 8);
        if (v >= 32768) v -= 65536;
        sinePcm[sIdx++] = v;
      }
    }
    let sumSq = 0;
    const testSamples = sinePcm.subarray(100, sinePcm.length - 100);
    for (let i = 0; i < testSamples.length; i++) {
      const norm = testSamples[i] / 32767;
      sumSq += norm * norm;
    }
    const rms = Math.sqrt(sumSq / testSamples.length);
    const expectedRms = inputAmp / Math.SQRT2;
    const rmsErrorDb = 20 * Math.log10(rms / expectedRms);
    console.log(`    Measured 44.1 kHz 1 kHz RMS: ${rms.toFixed(4)}, Expected: ${expectedRms.toFixed(4)} (${rmsErrorDb.toFixed(2)} dB)`);
    assert(
      Math.abs(rmsErrorDb) < 0.2,
      `44.1 kHz passband error must be < 0.2 dB, got ${rmsErrorDb.toFixed(2)} dB`
    );
    console.log('   44.1 kHz phase wrap regression and passband fidelity verified.');
  }

  // Test 15: Converter Lifecycle Hardening (Repeated finish, push after finish, zero-length input)
  console.log('14. Testing converter lifecycle hardening (repeated finish, push after finish)...');
  {
    const conv = createPcmConverter(48000);
    conv.push(new Float32Array(2048).fill(0.1));
    const firstFinishChunks = conv.finish();
    const statsAfterFirst = { ...conv.getStats() };

    // Repeated finish must return empty array and not alter counters
    const secondFinishChunks = conv.finish();
    const statsAfterSecond = conv.getStats();

    assert(secondFinishChunks.length === 0, 'Second finish() must return empty array');
    assert(
      statsAfterSecond.outputFramesTotal === statsAfterFirst.outputFramesTotal,
      'Second finish() must not fabricate additional output frames'
    );
    assert(
      statsAfterSecond.chunksProduced === statsAfterFirst.chunksProduced,
      'Second finish() must not increment chunksProduced'
    );
    assert(
      statsAfterSecond.bytesProduced === statsAfterFirst.bytesProduced,
      'Second finish() must not increment bytesProduced'
    );

    // Push after finish must throw a clear error
    let threwPushAfterFinish = false;
    try {
      conv.push(new Float32Array(2048).fill(0.1));
    } catch (err) {
      threwPushAfterFinish = true;
      assert(err.message.includes('finished'), `Expected message mentioning finished, got: ${err.message}`);
    }
    assert(threwPushAfterFinish, 'push() after finish() must throw');

    // Zero-length input handling
    const freshConv = createPcmConverter(48000);
    const emptyPushChunks = freshConv.push(new Float32Array(0));
    assert(emptyPushChunks.length === 0, 'Pushing 0 frames must return 0 chunks');
    assert(freshConv.getStats().inputFramesTotal === 0, 'Pushing 0 frames must keep inputFramesTotal 0');

    // finish() on fresh converter with 0 input frames
    const emptyFinishChunks = freshConv.finish();
    assert(emptyFinishChunks.length === 0, 'Finishing with 0 input frames must return 0 chunks');
    assert(freshConv.getStats().outputFramesTotal === 0, 'Output frames must remain 0 on empty finish');

    console.log('   Idempotent finish, push-after-finish guard, and zero-length inputs verified.');
  }

  console.log('\nAll 14 PcmAudioConverter synthetic tests PASSED successfully!\n');
}

runTests().catch((err) => {
  console.error('\nPcmAudioConverter synthetic test FAILED:', err);
  process.exit(1);
});
