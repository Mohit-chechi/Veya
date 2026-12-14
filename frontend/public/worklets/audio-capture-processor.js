/**
 * CallSathi Raw Audio Capture Processor (AudioWorklet).
 *
 * Runs on the audio rendering thread inside AudioWorkletGlobalScope:
 * - Batches incoming Float32 samples into fixed 2048-frame mono blocks.
 * - Handles variable render quantum lengths (does not assume 128 samples).
 * - Averages multi-channel inputs into mono.
 * - Real-time safe: zero console logging, zero promises, zero blocking, zero repeated allocations in process().
 * - Fixed pre-allocated pool of 8 Float32Array buffers (64 KiB total memory, ~341ms headroom at 48kHz).
 * - Transfers buffer ownership to main thread via MessagePort.
 * - Recycles returned ArrayBuffers upon receipt of 'return_buffer'.
 * - Signals explicit 'overrun' failure if pool is exhausted under main-thread backpressure.
 */

// Fallback base class when running in test environments that mock AudioWorkletProcessor
const BaseProcessor =
  typeof AudioWorkletProcessor !== 'undefined'
    ? AudioWorkletProcessor
    : class {
        constructor() {
          this.port = {
            postMessage: () => {},
            onmessage: null,
          };
        }
      };

export class AudioCaptureProcessor extends BaseProcessor {
  constructor(options) {
    super(options);

    const requestedPool = options?.processorOptions?.poolSize;
    this.blockSize = 2048;
    this.poolSize =
      Number.isInteger(requestedPool) && requestedPool >= 8 && requestedPool <= 64
        ? requestedPool
        : 8;
    this.seq = 0;
    this.attemptId = 0;
    this.isStopped = false;
    this.hasOverrun = false;
    this.writeIndex = 0;

    // Pre-allocate buffer pool (8 buffers * 2048 floats * 4 bytes = 65,536 bytes)
    this.freePool = [];
    for (let i = 0; i < this.poolSize; i++) {
      this.freePool.push(new Float32Array(this.blockSize));
    }

    // Active accumulator buffer
    this.currentBuffer = this.freePool.pop();

    this.port.onmessage = (event) => {
      this.handlePortMessage(event.data);
    };
  }

  handlePortMessage(msg) {
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'init') {
      this.attemptId = typeof msg.attemptId === 'number' ? msg.attemptId : 0;
      this.isStopped = false;
      this.hasOverrun = false;
      this.seq = 0;
      this.writeIndex = 0;
    } else if (msg.type === 'return_buffer') {
      // Recycled buffer from main thread
      if (
        msg.buffer instanceof ArrayBuffer &&
        msg.buffer.byteLength === this.blockSize * 4
      ) {
        this.freePool.push(new Float32Array(msg.buffer));
      }
    } else if (msg.type === 'stop') {
      this.isStopped = true;
    }
  }

  process(inputs, outputs, parameters) {
    if (this.isStopped || this.hasOverrun) {
      return true;
    }

    const input = inputs[0];
    if (!input || input.length === 0) {
      return true;
    }

    const channels = input.length;
    const quantumLength = input[0].length;
    if (quantumLength === 0) {
      return true;
    }

    const sampleRate =
      typeof globalThis.sampleRate === 'number' ? globalThis.sampleRate : 48000;

    for (let i = 0; i < quantumLength; i++) {
      let monoSample;
      if (channels === 1) {
        monoSample = input[0][i];
      } else {
        let sum = 0;
        for (let c = 0; c < channels; c++) {
          sum += input[c][i];
        }
        monoSample = sum / channels;
      }

      this.currentBuffer[this.writeIndex++] = monoSample;

      // When block is complete (2048 frames reached)
      if (this.writeIndex >= this.blockSize) {
        const fullBlock = this.currentBuffer;
        this.writeIndex = 0;

        // Obtain next buffer from the pre-allocated pool
        if (this.freePool.length > 0) {
          this.currentBuffer = this.freePool.pop();
        } else {
          // Pool is exhausted! Main thread backpressure overrun failure
          this.hasOverrun = true;
          this.port.postMessage({
            type: 'overrun',
            attemptId: this.attemptId,
            message:
              'AudioWorklet buffer pool exhausted: main thread backpressure exceeded maximum buffer headroom.',
          });

          // Deliver final full block before halting
          this.port.postMessage(
            {
              type: 'block',
              attemptId: this.attemptId,
              seq: this.seq++,
              buffer: fullBlock.buffer,
              sampleCount: this.blockSize,
              sampleRate,
            },
            [fullBlock.buffer]
          );
          return true;
        }

        // Post completed block to main thread transferring the ArrayBuffer
        this.port.postMessage(
          {
            type: 'block',
            attemptId: this.attemptId,
            seq: this.seq++,
            buffer: fullBlock.buffer,
            sampleCount: this.blockSize,
            sampleRate,
          },
          [fullBlock.buffer]
        );
      }
    }

    return true;
  }
}

// Register processor in AudioWorkletGlobalScope when running in browser
if (typeof registerProcessor === 'function') {
  registerProcessor('audio-capture-processor', AudioCaptureProcessor);
}

