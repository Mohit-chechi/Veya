export type CallStatus = 'active' | 'completed' | 'interrupted' | 'failed';

export type CallEndReason =
  | 'user_end'
  | 'assistant_end'
  | 'browser_disconnect'
  | 'provider_error'
  | 'server_shutdown';

export type AudioTrackState = 'recording' | 'ready' | 'unavailable' | 'failed';

export type TranscriptState = 'available' | 'partial' | 'unavailable';

export type SummaryState = 'pending' | 'complete' | 'unavailable' | 'failed';

export interface AudioTrackMetadata {
  state: AudioTrackState;
  fileId: string | null;
  sampleRate: 16000 | 24000;
  byteCount: number;
  durationMs: number;
}

export interface CallRecord {
  callId: string;
  sessionId: string;
  startedAt: Date;
  endedAt: Date | null;
  durationMs: number;
  status: CallStatus;
  endReason: CallEndReason | null;
  personaId: string;
  model: string;
  callerAudio: AudioTrackMetadata;
  assistantAudio: AudioTrackMetadata;
  transcriptState: TranscriptState;
  summaryState: SummaryState;
  summary: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type TranscriptSpeaker = 'caller' | 'assistant';

export interface TranscriptEntry {
  callId: string;
  speaker: TranscriptSpeaker;
  text: string;
  arrivalOrder: number;
  timestampMs: number;
}

export interface ConversationFinalizedMessage {
  type: 'conversation.finalized';
  callId: string;
  streamId: string;
  status: Exclude<CallStatus, 'active'>;
  endReason: CallEndReason;
  saved: boolean;
  callRecordSaved: boolean;
  transcriptSaved: boolean;
  callerAudioState: AudioTrackState;
  assistantAudioState: AudioTrackState;
  summaryState: SummaryState;
  error: string | null;
}
