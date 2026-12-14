'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AudioProcessingSettings } from '../services/audio-constraints';
import { PcmPlayback } from '../services/pcm-playback';
import { PcmStreamingManager } from '../services/pcm-streaming';
import {
  SessionSocketManager,
  type ConversationFinalizedEvent,
} from '../services/session-socket';

export type ConversationState =
  | 'idle'
  | 'connecting'
  | 'requesting'
  | 'active'
  | 'ending'
  | 'stopping';

export type ConversationActivity =
  | 'idle'
  | 'connecting'
  | 'requesting'
  | 'listening'
  | 'speaking'
  | 'interrupted'
  | 'ending'
  | 'stopping';

export interface ConversationSaveFeedback {
  saved: boolean;
  message: string;
  callId?: string;
  endReason?: ConversationFinalizedEvent['endReason'];
}

function formatSaveFeedback(finalized: ConversationFinalizedEvent): ConversationSaveFeedback {
  if (finalized.saved) {
    return {
      saved: true,
      callId: finalized.callId,
      endReason: finalized.endReason,
      message:
        finalized.endReason === 'assistant_end'
          ? 'Call saved. CallSathi confirmed and ended the call.'
          : 'Call saved.',
    };
  }

  const reasons: string[] = [];
  if (!finalized.callRecordSaved) reasons.push('database record failed');
  if (!finalized.transcriptSaved) reasons.push('transcript save failed');
  if (finalized.callerAudioState === 'failed') reasons.push('caller audio save failed');
  if (finalized.assistantAudioState === 'failed') reasons.push('assistant audio save failed');
  if (reasons.length === 0 && finalized.error) reasons.push(finalized.error);

  const detail = reasons.length > 0 ? reasons.join(', ') : 'unknown save failure';
  return {
    saved: false,
    callId: finalized.callId,
    endReason: finalized.endReason,
    message: `Call ended, but saving failed (${detail}).`,
  };
}

export function useVoiceConversation() {
  const [state, setState] = useState<ConversationState>('idle');
  const [activity, setActivity] = useState<ConversationActivity>('idle');
  const [micCapturing, setMicCapturing] = useState<boolean>(false);
  const [startedAtMs, setStartedAtMs] = useState<number | null>(null);
  const [activeCallId, setActiveCallId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<ConversationSaveFeedback | null>(null);

  const stopRef = useRef<(() => Promise<void>) | null>(null);
  const destroySyncRef = useRef<(() => void) | null>(null);
  const micLevelListenersRef = useRef<Set<(levelPercent: number) => void>>(new Set());
  const isMountedRef = useRef<boolean>(true);

  const subscribeMicLevel = useCallback((listener: (levelPercent: number) => void) => {
    micLevelListenersRef.current.add(listener);
    return () => {
      micLevelListenersRef.current.delete(listener);
    };
  }, []);

  const stop = useCallback(async () => {
    if (stopRef.current) {
      await stopRef.current();
    } else {
      setState('idle');
      setActivity('idle');
      setMicCapturing(false);
      setStartedAtMs(null);
      setActiveCallId(null);
    }
  }, []);

  const start = useCallback((deviceId?: string, audioSettings?: Partial<AudioProcessingSettings>) => {
    if (destroySyncRef.current) return;
    setError(null);
    setSaveFeedback(null);
    setMicCapturing(false);
    setActiveCallId(null);
    setStartedAtMs(null);

    let isStopping = false;
    let assistantEnding = false;
    let assistantFinalizeStarted = false;
    let disposed = false;
    let interruptResetTimer: number | null = null;
    let lastFinalizedFromServer: ConversationFinalizedEvent | null = null;

    const clearInterruptTimer = () => {
      if (interruptResetTimer !== null) {
        window.clearTimeout(interruptResetTimer);
        interruptResetTimer = null;
      }
    };

    let playback: PcmPlayback;
    try {
      // Unlock playback from the Start conversation click before awaiting the network.
      playback = new PcmPlayback({
        onPlaybackChange: (isPlaying) => {
          if (disposed || isStopping || assistantEnding || !isMountedRef.current) return;
          if (isPlaying) {
            clearInterruptTimer();
            setActivity('speaking');
          } else {
            setActivity((prev) => (prev === 'speaking' ? 'listening' : prev));
          }
        },
      });
    } catch {
      setError('Could not start audio playback in this browser.');
      return;
    }

    const destroySync = () => {
      if (disposed) return;
      disposed = true;
      clearInterruptTimer();
      destroySyncRef.current = null;
      stopRef.current = null;
      unsubLevel();
      for (const listener of micLevelListenersRef.current) {
        try {
          listener(0);
        } catch {}
      }
      streaming.destroy();
      socket.destroy();
      playback.destroy();
    };

    const fail = (message: string) => {
      if (disposed || isStopping) return;
      destroySync();
      if (!isMountedRef.current) return;
      if (lastFinalizedFromServer) {
        setSaveFeedback(formatSaveFeedback(lastFinalizedFromServer));
      }
      setError(message);
      setState('idle');
      setActivity('idle');
      setMicCapturing(false);
      setStartedAtMs(null);
      setActiveCallId(null);
    };

    const stopGracefully = async () => {
      if (disposed || isStopping) return;
      isStopping = true;
      clearInterruptTimer();

      if (isMountedRef.current) {
        setMicCapturing(false);
      }

      // Stop speaker output immediately
      playback.destroy();

      if (!streaming.getActiveStreamId()) {
        destroySync();
        if (isMountedRef.current) {
          setState('idle');
          setActivity('idle');
          setMicCapturing(false);
          setStartedAtMs(null);
          setActiveCallId(null);
        }
        return;
      }

      if (isMountedRef.current) {
        setState('stopping');
        setActivity('stopping');
      }
      try {
        const finalized = await streaming.stopConversation();
        if (isMountedRef.current) {
          if (finalized) {
            setSaveFeedback(formatSaveFeedback(finalized));
          } else if (lastFinalizedFromServer) {
            setSaveFeedback(formatSaveFeedback(lastFinalizedFromServer));
          } else {
            setSaveFeedback({
              saved: false,
              message: 'Call ended, but save confirmation was not received.',
            });
          }
        }
      } catch (err) {
        if (isMountedRef.current) {
          setSaveFeedback({
            saved: false,
            message:
              err instanceof Error
                ? `Call ended, but saving could not be confirmed: ${err.message}`
                : 'Call ended, but saving failed.',
          });
        }
      } finally {
        disposed = true;
        destroySyncRef.current = null;
        stopRef.current = null;
        socket.disconnect();
        if (isMountedRef.current) {
          setState('idle');
          setActivity('idle');
          setMicCapturing(false);
          setStartedAtMs(null);
          setActiveCallId(null);
        }
      }
    };

    const finalizeFromAssistantEnd = async () => {
      if (disposed || isStopping || assistantFinalizeStarted) return;
      assistantEnding = true;
      assistantFinalizeStarted = true;
      clearInterruptTimer();

      if (isMountedRef.current) {
        setState('ending');
        setActivity('ending');
        setMicCapturing(false);
      }

      // Stop microphone capture immediately while letting CallSathi finish speaking her goodbye
      streaming.stopMicrophoneCapture();
      await playback.whenDrained(6000);

      if (!disposed && !isStopping) {
        await stopGracefully();
      }
    };

    const socket = new SessionSocketManager({
      onStateChange: (socketState) => {
        if (socketState === 'disconnected' && !isStopping) {
          fail('The backend disconnected during the conversation.');
        }
      },
      onSessionReady: () => void streaming.start(deviceId, 'conversation', audioSettings),
      onError: (message) => {
        if (message && !isStopping) fail(message);
      },
      onReplyAudio: (pcm) => {
        if (isStopping || disposed) return;
        try {
          playback.enqueue(pcm);
        } catch (err) {
          fail(err instanceof Error ? err.message : 'Could not play the voice reply.');
        }
      },
      onReplyInterrupted: () => {
        playback.clear();
        if (disposed || isStopping || assistantEnding || !isMountedRef.current) return;
        clearInterruptTimer();
        setActivity('interrupted');
        interruptResetTimer = window.setTimeout(() => {
          interruptResetTimer = null;
          if (!disposed && !isStopping && !assistantEnding && isMountedRef.current) {
            setActivity((prev) => (prev === 'interrupted' ? 'listening' : prev));
          }
        }, 1100);
      },
      onConversationEnding: () => {
        if (disposed || isStopping || !isMountedRef.current) return;
        clearInterruptTimer();
        assistantEnding = true;
        setState('ending');
        setActivity('ending');
        setMicCapturing(false);
        streaming.stopMicrophoneCapture();
      },
      onConversationEndRequested: () => {
        void finalizeFromAssistantEnd();
      },
      onConversationFinalized: (event) => {
        lastFinalizedFromServer = event;
      },
    });

    const streaming = new PcmStreamingManager(socket, {
      onStateChange: (streamState) => {
        if (disposed || isStopping || assistantEnding || !isMountedRef.current) return;
        if (streamState === 'requesting') {
          const streamInfo = socket.getActiveAudioStream();
          if (streamInfo?.callId) {
            setActiveCallId(streamInfo.callId);
          }
          setState('requesting');
          setActivity('requesting');
          setMicCapturing(false);
        } else if (streamState === 'active') {
          setState('active');
          setActivity('listening');
          setMicCapturing(true);
          setStartedAtMs((prev) => prev ?? Date.now());
        }
      },
      onError: (message) => {
        if (message && !isStopping) fail(message);
      },
      onStatisticsChange: () => {},
    });

    const unsubLevel = streaming.subscribeInputLevel((level) => {
      if (disposed || isStopping || assistantEnding) return;
      for (const listener of micLevelListenersRef.current) {
        try {
          listener(level);
        } catch {}
      }
    });

    destroySyncRef.current = destroySync;
    stopRef.current = stopGracefully;
    setState('connecting');
    setActivity('connecting');

    void playback
      .resume()
      .then(() => {
        if (!disposed && !isStopping) return socket.connect();
      })
      .catch(() => fail('Could not start audio playback in this browser.'));
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    const handlePageHide = () => {
      destroySyncRef.current?.();
    };
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      isMountedRef.current = false;
      window.removeEventListener('pagehide', handlePageHide);
      destroySyncRef.current?.();
    };
  }, []);

  return {
    state,
    activity,
    micCapturing,
    startedAtMs,
    activeCallId,
    error,
    saveFeedback,
    subscribeMicLevel,
    start,
    stop,
  };
}
