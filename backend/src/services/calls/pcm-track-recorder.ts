import * as fs from 'node:fs';
import * as path from 'node:path';
import { writeWavFromPcmFile } from '../../utils/wav';
import { AudioTrackMetadata } from './call-types';

export type GridFsWavUploader = (
  wavFilePath: string,
  filename: string,
  metadata: Record<string, unknown>
) => Promise<string>;

export interface PcmTrackRecorderOptions {
  callId: string;
  track: 'caller' | 'assistant';
  sampleRate: 16000 | 24000;
  baseTempDir?: string;
  maxQueuedBytes?: number;
  maxFileBytes?: number;
  /** Test/diagnostic fault injection hook for disk write errors. */
  simulateWriteFailureAfterBytes?: number;
}

const DEFAULT_MAX_QUEUED_BYTES = 2 * 1024 * 1024; // 2 MiB bounded queue per track
const DEFAULT_MAX_FILE_BYTES = 64 * 1024 * 1024; // 64 MiB safeguard per track

/**
 * Incrementally writes incoming raw PCM chunks to a call-owned temporary file
 * using a bounded single-writer async queue, then constructs a valid RIFF/WAVE file
 * via streaming I/O and uploads it to GridFS on finalization.
 *
 * Never buffers an entire call in memory and never throws synchronously into the
 * real-time PCM forwarding path.
 */
export class PcmTrackRecorder {
  public readonly callId: string;
  public readonly track: 'caller' | 'assistant';
  public readonly sampleRate: 16000 | 24000;
  public readonly tempDir: string;
  public readonly pcmFilePath: string;
  public readonly wavFilePath: string;

  private readonly maxQueuedBytes: number;
  private readonly maxFileBytes: number;
  private readonly simulateWriteFailureAfterBytes?: number;

  private queue: Buffer[] = [];
  private queuedBytes = 0;
  private writtenBytes = 0;
  private failed = false;
  private closed = false;
  private writeError: Error | null = null;
  private writerPromise: Promise<void> | null = null;
  private fileHandle: fs.promises.FileHandle | null = null;

  constructor(options: PcmTrackRecorderOptions) {
    this.callId = options.callId;
    this.track = options.track;
    this.sampleRate = options.sampleRate;
    const baseDir =
      options.baseTempDir ?? path.resolve(__dirname, '../../../tmp/recordings');
    this.tempDir = path.join(baseDir, options.callId);
    this.pcmFilePath = path.join(this.tempDir, `${options.track}.pcm`);
    this.wavFilePath = path.join(this.tempDir, `${options.track}.wav`);
    this.maxQueuedBytes = options.maxQueuedBytes ?? DEFAULT_MAX_QUEUED_BYTES;
    this.maxFileBytes = options.maxFileBytes ?? DEFAULT_MAX_FILE_BYTES;
    this.simulateWriteFailureAfterBytes = options.simulateWriteFailureAfterBytes;
  }

  /**
   * Synchronous, non-blocking enqueue called from audio forwarding callbacks.
   * Copies nothing if already failed/closed; drops queue on bounded limit overflow.
   */
  public enqueue(chunk: Buffer): void {
    if (this.failed || this.closed || chunk.length === 0) {
      return;
    }

    if (this.writtenBytes + this.queuedBytes + chunk.length > this.maxFileBytes) {
      this.markWriteFailed(
        new Error(`Recording track "${this.track}" exceeded maximum file size limit.`)
      );
      return;
    }

    if (this.queuedBytes + chunk.length > this.maxQueuedBytes) {
      this.markWriteFailed(
        new Error(`Recording track "${this.track}" write queue exceeded memory bound.`)
      );
      return;
    }

    // Store an independent slice/copy so callers reusing buffers cannot mutate queued bytes.
    this.queue.push(Buffer.from(chunk));
    this.queuedBytes += chunk.length;

    if (!this.writerPromise) {
      this.writerPromise = this.drainQueue();
    }
  }

  private markWriteFailed(err: Error): void {
    if (this.failed) return;
    this.failed = true;
    this.writeError = err;
    this.queue = [];
    this.queuedBytes = 0;
  }

  private async drainQueue(): Promise<void> {
    try {
      while (this.queue.length > 0 && !this.failed) {
        if (!this.fileHandle) {
          await fs.promises.mkdir(this.tempDir, { recursive: true });
          this.fileHandle = await fs.promises.open(this.pcmFilePath, 'w');
        }

        const next = this.queue.shift()!;
        this.queuedBytes -= next.length;

        if (
          this.simulateWriteFailureAfterBytes !== undefined &&
          this.writtenBytes + next.length > this.simulateWriteFailureAfterBytes
        ) {
          throw new Error(`Simulated disk write failure on track "${this.track}".`);
        }

        await this.fileHandle.write(next, 0, next.length);
        this.writtenBytes += next.length;
      }
    } catch (err) {
      this.markWriteFailed(err instanceof Error ? err : new Error(String(err)));
    } finally {
      this.writerPromise = null;
      if (this.queue.length > 0 && !this.failed) {
        this.writerPromise = this.drainQueue();
      }
    }
  }

  /**
   * Flushes pending writes, builds the completed WAV file, uploads it to GridFS,
   * cleans up call-owned temp files, and returns final AudioTrackMetadata.
   */
  public async finalize(uploadWav: GridFsWavUploader): Promise<{
    metadata: AudioTrackMetadata;
    errorMessage: string | null;
  }> {
    this.closed = true;

    // Wait for any active writer loop to finish
    while (this.writerPromise) {
      await this.writerPromise;
    }

    if (this.fileHandle) {
      try {
        await this.fileHandle.close();
      } catch {}
      this.fileHandle = null;
    }

    const bytesPerMs = (this.sampleRate * 2) / 1000;
    const durationMs = Math.round((this.writtenBytes / bytesPerMs) * 1000) / 1000;

    try {
      if (this.failed) {
        return {
          metadata: {
            state: 'failed',
            fileId: null,
            sampleRate: this.sampleRate,
            byteCount: this.writtenBytes,
            durationMs,
          },
          errorMessage: this.writeError?.message ?? `Recording write failed on "${this.track}".`,
        };
      }

      if (this.writtenBytes === 0) {
        return {
          metadata: {
            state: 'unavailable',
            fileId: null,
            sampleRate: this.sampleRate,
            byteCount: 0,
            durationMs: 0,
          },
          errorMessage: null,
        };
      }

      await writeWavFromPcmFile(this.pcmFilePath, this.wavFilePath, {
        sampleRate: this.sampleRate,
        channels: 1,
        bitDepth: 16,
      });

      const filename = `${this.callId}-${this.track}.wav`;
      const fileId = await uploadWav(this.wavFilePath, filename, {
        callId: this.callId,
        track: this.track,
        sampleRate: this.sampleRate,
        channels: 1,
        bitDepth: 16,
      });

      return {
        metadata: {
          state: 'ready',
          fileId,
          sampleRate: this.sampleRate,
          byteCount: this.writtenBytes,
          durationMs,
        },
        errorMessage: null,
      };
    } catch (err) {
      return {
        metadata: {
          state: 'failed',
          fileId: null,
          sampleRate: this.sampleRate,
          byteCount: this.writtenBytes,
          durationMs,
        },
        errorMessage: err instanceof Error ? err.message : String(err),
      };
    } finally {
      await this.cleanupTempFiles();
    }
  }

  /**
   * Deletes only the temp files owned by this track/call and removes the call's
   * temp directory if empty.
   */
  public async cleanupTempFiles(): Promise<void> {
    for (const filePath of [this.pcmFilePath, this.wavFilePath]) {
      try {
        await fs.promises.unlink(filePath);
      } catch {}
    }
    try {
      await fs.promises.rmdir(this.tempDir);
    } catch {}
  }
}
