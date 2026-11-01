import {
  createWavBuffer,
  parseWavHeader,
  parseSampleRateFromMime,
  validatePcmFormat,
} from '../utils/wav';

function assert(condition: boolean, msg: string): void {
  if (!condition) {
    throw new Error(`Assertion failed: ${msg}`);
  }
}

export function runSyntheticWavTests(): void {
  console.log('--- Running Synthetic WAV Verification Suite ---');

  // 1. Format validation tests
  console.log('1. Testing validatePcmFormat...');
  const valid = validatePcmFormat({ sampleRate: 24000 });
  assert(valid.sampleRate === 24000, 'sampleRate must be 24000');
  assert(valid.channels === 1, 'default channels must be 1 (mono)');
  assert(valid.bitDepth === 16, 'default bitDepth must be 16');
  assert(valid.bytesPerSample === 2, 'bytesPerSample must be 2');
  assert(valid.blockAlign === 2, 'blockAlign must be 2');
  assert(valid.byteRate === 48000, 'byteRate must be 48000');

  let threw = false;
  try {
    validatePcmFormat({ sampleRate: 0 });
  } catch {
    threw = true;
  }
  assert(threw, 'Should throw on sampleRate 0');

  threw = false;
  try {
    validatePcmFormat({ sampleRate: 24000, channels: -1 });
  } catch {
    threw = true;
  }
  assert(threw, 'Should throw on negative channels');

  threw = false;
  try {
    validatePcmFormat({ sampleRate: 24000, bitDepth: 12 });
  } catch {
    threw = true;
  }
  assert(threw, 'Should throw on unsupported bitDepth (12)');
  console.log('   validatePcmFormat passed.');

  // 2. MIME parsing tests
  console.log('2. Testing parseSampleRateFromMime...');
  assert(parseSampleRateFromMime('audio/pcm;rate=24000') === 24000, 'Parse rate=24000');
  assert(parseSampleRateFromMime('audio/pcm; rate=16000') === 16000, 'Parse rate=16000 with spaces');
  assert(parseSampleRateFromMime('audio/pcm;sampling_rate=48000') === 48000, 'Parse sampling_rate=48000');

  threw = false;
  try {
    parseSampleRateFromMime('audio/pcm');
  } catch {
    threw = true;
  }
  assert(threw, 'Should throw when rate parameter is absent');

  threw = false;
  try {
    parseSampleRateFromMime('audio/pcm;rate=-500');
  } catch {
    threw = true;
  }
  assert(threw, 'Should throw on negative rate');
  console.log('   parseSampleRateFromMime passed.');

  // 3. Synthetic WAV generation and parsing
  console.log('3. Testing createWavBuffer and parseWavHeader with synthetic 440Hz sine wave...');
  const sampleRate = 24000;
  const numSamples = 24000; // exactly 1.0 second
  const bytesPerSample = 2; // 16-bit
  const pcmBytes = numSamples * bytesPerSample; // 48,000 bytes

  // Generate 1 second of 440Hz audio tone in 16-bit little-endian PCM
  const syntheticPcm = Buffer.alloc(pcmBytes);
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const sample = Math.sin(2 * Math.PI * 440 * t) * 32767;
    syntheticPcm.writeInt16LE(Math.round(sample), i * 2);
  }

  const wavBuffer = createWavBuffer(syntheticPcm, { sampleRate: 24000 });
  assert(wavBuffer.length === 44 + pcmBytes, `WAV buffer length must be 48044 bytes, got ${wavBuffer.length}`);

  // Inspect binary header offsets
  assert(wavBuffer.toString('ascii', 0, 4) === 'RIFF', 'RIFF chunk ID');
  assert(wavBuffer.readUInt32LE(4) === 36 + pcmBytes, 'RIFF chunk size (36 + dataSize)');
  assert(wavBuffer.toString('ascii', 8, 12) === 'WAVE', 'WAVE format marker');
  assert(wavBuffer.toString('ascii', 12, 16) === 'fmt ', 'fmt subchunk ID');
  assert(wavBuffer.readUInt32LE(16) === 16, 'fmt subchunk size (16 for PCM)');
  assert(wavBuffer.readUInt16LE(20) === 1, 'AudioFormat (1 for PCM)');
  assert(wavBuffer.readUInt16LE(22) === 1, 'NumChannels (1 for mono)');
  assert(wavBuffer.readUInt32LE(24) === 24000, 'SampleRate (24000)');
  assert(wavBuffer.readUInt32LE(28) === 48000, 'ByteRate (48000)');
  assert(wavBuffer.readUInt16LE(32) === 2, 'BlockAlign (2)');
  assert(wavBuffer.readUInt16LE(34) === 16, 'BitsPerSample (16)');
  assert(wavBuffer.toString('ascii', 36, 40) === 'data', 'data subchunk ID');
  assert(wavBuffer.readUInt32LE(40) === pcmBytes, 'data subchunk size (48000)');

  // Inspect with parseWavHeader
  const meta = parseWavHeader(wavBuffer);
  assert(meta.sampleRate === 24000, 'Metadata sampleRate');
  assert(meta.channels === 1, 'Metadata channels');
  assert(meta.bitDepth === 16, 'Metadata bitDepth');
  assert(meta.byteRate === 48000, 'Metadata byteRate');
  assert(meta.blockAlign === 2, 'Metadata blockAlign');
  assert(meta.dataSize === 48000, 'Metadata dataSize');
  assert(meta.fileSize === 48044, 'Metadata fileSize');
  assert(meta.durationSeconds === 1.0, `Metadata duration: expected 1.0s, got ${meta.durationSeconds}s`);

  // 4. Boundary and rejection checks
  console.log('4. Testing error rejection on edge cases...');
  // Empty PCM buffer
  threw = false;
  try {
    createWavBuffer(Buffer.alloc(0), { sampleRate: 24000 });
  } catch {
    threw = true;
  }
  assert(threw, 'Should reject empty PCM data (0 bytes)');

  // Misaligned PCM buffer (odd number of bytes for 16-bit audio)
  threw = false;
  try {
    createWavBuffer(Buffer.alloc(48001), { sampleRate: 24000 });
  } catch {
    threw = true;
  }
  assert(threw, 'Should reject misaligned PCM frame length');

  // Corrupted header
  threw = false;
  try {
    const corrupted = Buffer.from(wavBuffer);
    corrupted.write('BAD!', 0, 4, 'ascii');
    parseWavHeader(corrupted);
  } catch {
    threw = true;
  }
  assert(threw, 'Should reject non-RIFF header');

  console.log('   Error rejection checks passed.');

  console.log('All synthetic WAV verification tests passed successfully!\n');
}

runSyntheticWavTests();

