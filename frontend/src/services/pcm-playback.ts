const REPLY_SAMPLE_RATE = 24000;
const PLAYBACK_LEAD_SECONDS = 0.05;
const MAX_QUEUED_SECONDS = 20;

export interface PcmPlaybackOptions {
  onPlaybackChange?: (isPlaying: boolean) => void;
}

/** Schedules the provider's raw PCM replies on the browser audio clock. */
export class PcmPlayback {
  private readonly context = new AudioContext();
  private readonly sources = new Set<AudioBufferSourceNode>();
  private readonly drainWaiters = new Set<() => void>();
  private readonly onPlaybackChange?: (isPlaying: boolean) => void;
  private nextStartTime = 0;
  private isPlaying = false;
  private destroyed = false;

  constructor(options: PcmPlaybackOptions = {}) {
    this.onPlaybackChange = options.onPlaybackChange;
  }

  private notifyDrained(): void {
    if (this.sources.size > 0 && !this.destroyed) return;
    for (const resolve of this.drainWaiters) {
      resolve();
    }
    this.drainWaiters.clear();
  }

  private updatePlayingState(next: boolean): void {
    if (this.destroyed || this.isPlaying === next) return;
    this.isPlaying = next;
    this.onPlaybackChange?.(next);
  }

  public resume(): Promise<void> {
    return this.context.resume();
  }

  public enqueue(pcm: ArrayBuffer): void {
    if (this.destroyed) return;
    if (pcm.byteLength === 0 || pcm.byteLength % 2 !== 0) {
      throw new Error('Received an invalid voice reply from CallSathi.');
    }

    const now = this.context.currentTime;
    const startTime = this.nextStartTime > now ? this.nextStartTime : now + PLAYBACK_LEAD_SECONDS;
    const frames = pcm.byteLength / 2;
    if (startTime + frames / REPLY_SAMPLE_RATE - now > MAX_QUEUED_SECONDS) {
      throw new Error('Voice replies are arriving faster than the browser can play them.');
    }

    const buffer = this.context.createBuffer(1, frames, REPLY_SAMPLE_RATE);
    const samples = buffer.getChannelData(0);
    const input = new DataView(pcm);
    for (let frame = 0; frame < frames; frame++) {
      samples[frame] = input.getInt16(frame * 2, true) / 32768;
    }

    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.context.destination);
    this.sources.add(source);
    source.onended = () => {
      source.disconnect();
      this.sources.delete(source);
      if (this.sources.size === 0) {
        this.updatePlayingState(false);
        this.notifyDrained();
      }
    };
    source.start(startTime);
    this.nextStartTime = startTime + buffer.duration;
    this.updatePlayingState(true);
  }

  /**
   * Resolves once all currently scheduled reply audio buffers finish playing
   * (or immediately on clear/destroy or when maxWaitMs elapses).
   */
  public whenDrained(maxWaitMs: number = 6000): Promise<void> {
    if (this.destroyed || this.sources.size === 0) {
      return Promise.resolve();
    }

    return new Promise<void>((resolve) => {
      let settled = false;
      const timer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        this.drainWaiters.delete(done);
        resolve();
      }, maxWaitMs);

      const done = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        this.drainWaiters.delete(done);
        resolve();
      };

      this.drainWaiters.add(done);
    });
  }

  public clear(): void {
    for (const source of this.sources) {
      source.onended = null;
      source.stop();
      source.disconnect();
    }
    this.sources.clear();
    this.nextStartTime = 0;
    this.updatePlayingState(false);
    this.notifyDrained();
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.clear();
    this.notifyDrained();
    void this.context.close().catch(() => {});
  }
}
