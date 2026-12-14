import { LiveServerContent } from '@google/genai';
import { TranscriptEntry, TranscriptSpeaker, TranscriptState } from './call-types';

const MAX_UTTERANCE_CHARS = 32 * 1024;
const MAX_TRANSCRIPT_ENTRIES = 5000;

interface ActiveTurnBuffer {
  text: string;
  timestampMs: number;
}

/**
 * Collects Gemini Live input/output audio transcriptions off the synchronous
 * microphone frame path, preserving exact supplier text, arrival order, and
 * timestamps relative to call start.
 */
export class TranscriptCollector {
  private readonly callId: string;
  private readonly startedAtMs: number;
  private readonly entries: TranscriptEntry[] = [];
  private readonly buffers: Record<TranscriptSpeaker, ActiveTurnBuffer | null> = {
    caller: null,
    assistant: null,
  };
  private nextArrivalOrder = 1;
  private hasCallerSpeech = false;
  private hasAssistantSpeech = false;

  constructor(callId: string, startedAtMs: number = Date.now()) {
    this.callId = callId;
    this.startedAtMs = startedAtMs;
  }

  /**
   * Processes a Gemini Live serverContent event safely outside audio forwarding.
   */
  public processServerContent(serverContent: LiveServerContent | undefined): void {
    if (!serverContent) return;

    const nowMs = Date.now();

    if (serverContent.inputTranscription) {
      this.appendFragment(
        'caller',
        serverContent.inputTranscription.text,
        Boolean(serverContent.inputTranscription.finished),
        nowMs
      );
    }

    if (serverContent.outputTranscription) {
      this.appendFragment(
        'assistant',
        serverContent.outputTranscription.text,
        Boolean(serverContent.outputTranscription.finished),
        nowMs
      );
    }

    // Flush active assistant turn on completion or interruption boundaries
    if (serverContent.turnComplete || serverContent.interrupted) {
      this.flushSpeaker('assistant');
    }
  }

  private appendFragment(
    speaker: TranscriptSpeaker,
    rawText: string | undefined,
    finished: boolean,
    nowMs: number
  ): void {
    const otherSpeaker: TranscriptSpeaker = speaker === 'caller' ? 'assistant' : 'caller';

    if (rawText && rawText.length > 0) {
      // Flush opposite speaker's pending turn before recording a new turn so arrivalOrder stays chronological
      if (this.buffers[otherSpeaker] && this.buffers[otherSpeaker]!.text.trim().length > 0) {
        this.flushSpeaker(otherSpeaker);
      }

      let current = this.buffers[speaker];
      if (!current) {
        current = {
          text: '',
          timestampMs: Math.max(0, nowMs - this.startedAtMs),
        };
        this.buffers[speaker] = current;
      }

      if (current.text.length < MAX_UTTERANCE_CHARS) {
        const remaining = MAX_UTTERANCE_CHARS - current.text.length;
        current.text += rawText.slice(0, remaining);
      }
    }

    if (finished) {
      this.flushSpeaker(speaker);
    }
  }

  private flushSpeaker(speaker: TranscriptSpeaker): void {
    const buf = this.buffers[speaker];
    this.buffers[speaker] = null;
    if (!buf) return;

    const trimmed = buf.text.trim();
    if (!trimmed) return;

    if (this.entries.length >= MAX_TRANSCRIPT_ENTRIES) {
      return;
    }

    if (speaker === 'caller') {
      this.hasCallerSpeech = true;
    } else {
      this.hasAssistantSpeech = true;
    }

    this.entries.push({
      callId: this.callId,
      speaker,
      text: trimmed,
      arrivalOrder: this.nextArrivalOrder++,
      timestampMs: buf.timestampMs,
    });
  }

  /**
   * Flushes any trailing buffered fragments at call end and returns ordered
   * transcript entries alongside computed transcriptState.
   */
  public finalize(): {
    entries: TranscriptEntry[];
    transcriptState: TranscriptState;
  } {
    // Flush whichever speaker started earlier first
    const callerBuf = this.buffers.caller;
    const assistantBuf = this.buffers.assistant;

    if (callerBuf && assistantBuf) {
      if (callerBuf.timestampMs <= assistantBuf.timestampMs) {
        this.flushSpeaker('caller');
        this.flushSpeaker('assistant');
      } else {
        this.flushSpeaker('assistant');
        this.flushSpeaker('caller');
      }
    } else {
      this.flushSpeaker('caller');
      this.flushSpeaker('assistant');
    }

    let transcriptState: TranscriptState = 'unavailable';
    if (this.hasCallerSpeech && this.hasAssistantSpeech) {
      transcriptState = 'available';
    } else if (this.hasCallerSpeech || this.hasAssistantSpeech) {
      transcriptState = 'partial';
    }

    return {
      entries: [...this.entries],
      transcriptState,
    };
  }
}
