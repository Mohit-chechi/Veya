/**
 * CallSathi PCM Audio Converter Service (V2C4B).
 *
 * Converts captured browser Float32 audio samples into a validated, mono, signed
 * 16-bit little-endian PCM stream suitable for Gemini Live real-time audio input:
 * - Target format: 16000 Hz, 1 channel (mono), 16-bit signed LE (MIME: audio/pcm;rate=16000).
 * - Supported input sample rates: 16000, 44100, 48000, 96000 Hz (rejects all others).
 * - High-quality streaming anti-alias resampling via linear-phase windowed-sinc / polyphase FIR filter.
 * - Exact rational phase progression eliminates cumulative sample-count and timing drift.
 * - Little-endian byte packing written explicitly to avoid host platform endianness assumptions.
 * - Strictly bounded memory: filter history (< 200 floats) and pending chunks (< 320 floats).
 * - 20 ms fixed PCM chunks (320 samples / 640 bytes), with valid frame-aligned final tail chunk on finish().
 * - Non-finite input rejection (NaN / Infinity) with controlled error reporting.
 * - Zero retained references to input buffers: safe against worklet buffer recycling.
 */

export interface PcmFormatMetadata {
  readonly sampleRate: 16000;
  readonly channels: 1;
  readonly bitDepth: 16;
  readonly byteOrder: 'little-endian';
  readonly encoding: 'pcm_s16le';
  readonly mimeType: 'audio/pcm;rate=16000';
  readonly chunkDurationMs: 20;
  readonly samplesPerChunk: 320;
  readonly bytesPerChunk: 640;
}

export const TARGET_PCM_METADATA: PcmFormatMetadata = Object.freeze({
  sampleRate: 16000,
  channels: 1,
  bitDepth: 16,
  byteOrder: 'little-endian',
  encoding: 'pcm_s16le',
  mimeType: 'audio/pcm;rate=16000',
  chunkDurationMs: 20,
  samplesPerChunk: 320,
  bytesPerChunk: 640,
});

export const SUPPORTED_INPUT_RATES = [16000, 44100, 48000, 96000] as const;
export type SupportedInputRate = (typeof SUPPORTED_INPUT_RATES)[number];

export interface PcmConverterStats {
  inputSampleRate: number;
  inputFramesTotal: number;
  outputFramesTotal: number;
  chunksProduced: number;
  bytesProduced: number;
  durationSeconds: number;
}

export interface PcmAudioConverter {
  readonly inputSampleRate: number;
  readonly metadata: PcmFormatMetadata;
  getStats(): PcmConverterStats;
  push(float32Block: Float32Array): Uint8Array[];
  finish(): Uint8Array[];
  dispose(): void;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x;
}

/**
 * Quantizes a single finite normalized Float32 sample to signed 16-bit integer.
 *
 * Mapping rules:
 * - -1.0 maps to -32768
 * - +1.0 maps to +32767
 * -  0.0 maps to 0
 * - Values outside [-1.0, 1.0] are strictly clamped.
 * - Non-finite values (NaN, +/-Infinity) throw a controlled Error.
 */
export function quantizeFloatToPcm16(sample: number): number {
  if (isNaN(sample) || !isFinite(sample)) {
    throw new Error(`Non-finite audio sample detected: ${sample}`);
  }
  const clamped = sample < -1.0 ? -1.0 : sample > 1.0 ? 1.0 : sample;
  const intVal =
    clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
  return intVal < -32768 ? -32768 : intVal > 32767 ? 32767 : intVal;
}

/**
 * Generates Blackman-windowed sinc FIR polyphase filter tables.
 */
function createFilterTable(
  inputRate: number,
  phases: number,
  tapsPerPhase: number,
  cutoffHz: number
): Float64Array[] {
  const totalTaps = phases * tapsPerPhase;
  const fc = cutoffHz / inputRate;
  const M = (totalTaps - 1) / 2;

  // We allocate phases + 1 phase tables so that phase index phases is valid
  // without wrap-around modulo. Row p = phases represents the exact continuous
  // transition to tap k + 1 of phase 0, guaranteeing continuous phase interpolation.
  const table: Float64Array[] = [];
  for (let p = 0; p <= phases; p++) {
    const row = new Float64Array(tapsPerPhase);
    let phaseSum = 0;
    for (let k = 0; k < tapsPerPhase; k++) {
      const i = k * phases + p;
      const x = (i - M) / phases;
      const sinc =
        x === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * x) / (Math.PI * x);
      const w =
        i >= 0 && i < totalTaps
          ? 0.42 -
            0.5 * Math.cos((2 * Math.PI * i) / (totalTaps - 1)) +
            0.08 * Math.cos((4 * Math.PI * i) / (totalTaps - 1))
          : 0.0;
      row[k] = sinc * w;
      phaseSum += row[k];
    }
    // Normalize phase coefficients so DC gain is unity (1.0)
    if (phaseSum !== 0) {
      for (let k = 0; k < tapsPerPhase; k++) {
        row[k] /= phaseSum;
      }
    }
    table.push(row);
  }

  return table;
}

class PcmAudioConverterImpl implements PcmAudioConverter {
  public readonly inputSampleRate: number;
  public readonly metadata: PcmFormatMetadata = TARGET_PCM_METADATA;

  private isDisposed = false;
  private isFinished = false;
  private inputFramesTotal = 0;
  private outputFramesTotal = 0;
  private chunksProduced = 0;
  private bytesProduced = 0;

  // Rational resampling parameters
  private readonly isPassThrough: boolean;
  private readonly step: number;
  private readonly den: number;
  private readonly phases: number = 1;
  private readonly tapsPerPhase: number = 0;
  private readonly filterDelay: number = 0;
  private readonly table: Float64Array[] = [];

  // Filter history buffer for continuous streaming
  private history: Float32Array;
  private historyLength: number;
  private phaseUnits: number = 0;

  // Pending output queue for forming exact 320-sample (640-byte) chunks
  private pendingBuffer: Float32Array;
  private pendingCount: number = 0;

  constructor(inputSampleRate: number) {
    if (!SUPPORTED_INPUT_RATES.includes(inputSampleRate as SupportedInputRate)) {
      throw new Error(
        `Unsupported input sample rate: ${inputSampleRate} Hz. Supported sample rates are ${SUPPORTED_INPUT_RATES.join(
          ', '
        )} Hz.`
      );
    }

    this.inputSampleRate = inputSampleRate;
    const targetRate = TARGET_PCM_METADATA.sampleRate;

    const g = gcd(inputSampleRate, targetRate);
    this.step = inputSampleRate / g;
    this.den = targetRate / g;

    if (inputSampleRate === targetRate) {
      this.isPassThrough = true;
      this.history = new Float32Array(0);
      this.historyLength = 0;
    } else {
      this.isPassThrough = false;

      let cutoff = 7200;
      if (inputSampleRate === 48000) {
        this.phases = 1;
        this.tapsPerPhase = 49;
        cutoff = 7200;
      } else if (inputSampleRate === 96000) {
        this.phases = 1;
        this.tapsPerPhase = 97;
        cutoff = 7200;
      } else if (inputSampleRate === 44100) {
        this.phases = 64;
        this.tapsPerPhase = 32;
        cutoff = 7000;
      }

      this.filterDelay = Math.floor((this.tapsPerPhase - 1) / 2);
      this.table = createFilterTable(
        inputSampleRate,
        this.phases,
        this.tapsPerPhase,
        cutoff
      );

      // Pre-fill history with causal zeros corresponding to filter delay
      this.history = new Float32Array(this.tapsPerPhase * 2);
      this.historyLength = this.filterDelay;
      this.phaseUnits = 0;
    }

    this.pendingBuffer = new Float32Array(1024);
    this.pendingCount = 0;
  }

  public getStats(): PcmConverterStats {
    const durationSeconds =
      this.outputFramesTotal > 0
        ? this.outputFramesTotal / TARGET_PCM_METADATA.sampleRate
        : 0;

    return {
      inputSampleRate: this.inputSampleRate,
      inputFramesTotal: this.inputFramesTotal,
      outputFramesTotal: this.outputFramesTotal,
      chunksProduced: this.chunksProduced,
      bytesProduced: this.bytesProduced,
      durationSeconds,
    };
  }

  private resampleBlock(block: Float32Array): Float32Array {
    if (this.isPassThrough) {
      return block;
    }

    const totalLen = this.historyLength + block.length;
    const combined = new Float32Array(totalLen);
    combined.set(this.history.subarray(0, this.historyLength), 0);
    combined.set(block, this.historyLength);

    const out: number[] = [];
    let pu = this.phaseUnits;

    while (Math.floor(pu / this.den) + this.tapsPerPhase <= totalLen) {
      const intPos = Math.floor(pu / this.den);
      const fracNum = pu % this.den;
      const frac = fracNum / this.den;

      const phaseFloat = frac * this.phases;
      const p0 = Math.floor(phaseFloat);
      const p1 = p0 + 1;
      const alpha = phaseFloat - p0;

      const t0 = this.table[p0];
      const t1 = this.table[p1];

      let sum = 0;
      for (let k = 0; k < this.tapsPerPhase; k++) {
        const coeff = (1 - alpha) * t0[k] + alpha * t1[k];
        sum += combined[intPos + k] * coeff;
      }
      out.push(sum);
      pu += this.step;
    }

    const intConsumed = Math.floor(pu / this.den);
    const remainingCount = totalLen - intConsumed;
    this.history = new Float32Array(
      Math.max(this.tapsPerPhase * 2, remainingCount)
    );
    this.history.set(combined.subarray(intConsumed));
    this.historyLength = remainingCount;
    this.phaseUnits = pu % this.den;

    return new Float32Array(out);
  }

  private encodeChunk(floats: Float32Array): Uint8Array {
    const chunk = new Uint8Array(floats.length * 2);
    for (let i = 0; i < floats.length; i++) {
      const intVal = quantizeFloatToPcm16(floats[i]);
      chunk[i * 2] = intVal & 0xff;
      chunk[i * 2 + 1] = (intVal >> 8) & 0xff;
    }
    return chunk;
  }

  public push(float32Block: Float32Array): Uint8Array[] {
    if (this.isDisposed) {
      throw new Error('Cannot push to a disposed PcmAudioConverter.');
    }
    if (this.isFinished) {
      throw new Error('Cannot push to a finished PcmAudioConverter.');
    }

    // Explicit validation: reject non-finite samples immediately
    for (let i = 0; i < float32Block.length; i++) {
      const val = float32Block[i];
      if (isNaN(val) || !isFinite(val)) {
        throw new Error(
          `Non-finite audio sample detected at input block index ${i}: ${val}. Conversion aborted.`
        );
      }
    }

    this.inputFramesTotal += float32Block.length;
    const resampled = this.resampleBlock(float32Block);
    if (resampled.length === 0) {
      return [];
    }

    // Append resampled floats to pending buffer
    const requiredCap = this.pendingCount + resampled.length;
    if (requiredCap > this.pendingBuffer.length) {
      const newBuf = new Float32Array(
        Math.max(this.pendingBuffer.length * 2, requiredCap)
      );
      newBuf.set(this.pendingBuffer.subarray(0, this.pendingCount));
      this.pendingBuffer = newBuf;
    }
    this.pendingBuffer.set(resampled, this.pendingCount);
    this.pendingCount += resampled.length;

    // Emit fixed 20 ms (320 samples / 640 bytes) chunks
    const chunks: Uint8Array[] = [];
    const samplesPerChunk = TARGET_PCM_METADATA.samplesPerChunk;
    const bytesPerChunk = TARGET_PCM_METADATA.bytesPerChunk;

    while (this.pendingCount >= samplesPerChunk) {
      const chunkFloats = this.pendingBuffer.subarray(0, samplesPerChunk);
      const chunkBytes = this.encodeChunk(chunkFloats);
      chunks.push(chunkBytes);

      this.outputFramesTotal += samplesPerChunk;
      this.chunksProduced++;
      this.bytesProduced += bytesPerChunk;

      this.pendingBuffer.copyWithin(0, samplesPerChunk, this.pendingCount);
      this.pendingCount -= samplesPerChunk;
    }

    return chunks;
  }

  public finish(): Uint8Array[] {
    if (this.isDisposed || this.isFinished) {
      return [];
    }
    this.isFinished = true;

    // Flush tail filter delay by passing causal zeros through resampler
    if (!this.isPassThrough && this.filterDelay > 0) {
      const flushZeros = new Float32Array(this.filterDelay);
      const resampled = this.resampleBlock(flushZeros);
      if (resampled.length > 0) {
        const requiredCap = this.pendingCount + resampled.length;
        if (requiredCap > this.pendingBuffer.length) {
          const newBuf = new Float32Array(
            Math.max(this.pendingBuffer.length * 2, requiredCap)
          );
          newBuf.set(this.pendingBuffer.subarray(0, this.pendingCount));
          this.pendingBuffer = newBuf;
        }
        this.pendingBuffer.set(resampled, this.pendingCount);
        this.pendingCount += resampled.length;
      }
    }

    const chunks: Uint8Array[] = [];
    const samplesPerChunk = TARGET_PCM_METADATA.samplesPerChunk;
    const bytesPerChunk = TARGET_PCM_METADATA.bytesPerChunk;

    // Full 320-sample chunks
    while (this.pendingCount >= samplesPerChunk) {
      const chunkFloats = this.pendingBuffer.subarray(0, samplesPerChunk);
      const chunkBytes = this.encodeChunk(chunkFloats);
      chunks.push(chunkBytes);

      this.outputFramesTotal += samplesPerChunk;
      this.chunksProduced++;
      this.bytesProduced += bytesPerChunk;

      this.pendingBuffer.copyWithin(0, samplesPerChunk, this.pendingCount);
      this.pendingCount -= samplesPerChunk;
    }

    // Frame-aligned final partial chunk
    if (this.pendingCount > 0) {
      const partialFloats = this.pendingBuffer.subarray(0, this.pendingCount);
      const partialBytes = this.encodeChunk(partialFloats);
      chunks.push(partialBytes);

      this.outputFramesTotal += this.pendingCount;
      this.chunksProduced++;
      this.bytesProduced += partialBytes.length;
      this.pendingCount = 0;
    }

    return chunks;
  }

  public dispose(): void {
    this.isDisposed = true;
    this.isFinished = true;
    this.history = new Float32Array(0);
    this.historyLength = 0;
    this.pendingBuffer = new Float32Array(0);
    this.pendingCount = 0;
  }
}

export function createPcmConverter(inputSampleRate: number): PcmAudioConverter {
  return new PcmAudioConverterImpl(inputSampleRate);
}

