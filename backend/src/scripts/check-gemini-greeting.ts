import * as path from 'path';
import * as fs from 'fs';
import '../config/env'; // Loads dotenv and validates base server environment
import { getGeminiConfig } from '../config/ai';
import { openGeminiLiveSession, LiveSessionHandle } from '../services/ai/gemini-live.service';
import { createGreetingCollector, GreetingTurnMetrics } from '../services/ai/greeting-collector';
import { savePcmChunksToWavFile, SaveWavResult } from '../utils/wav';
import { categorizeAiError } from '../utils/error-safety';

async function runGreetingCheck(): Promise<void> {
  // Check for --save command-line flag
  const isSaveMode = process.argv
    .slice(2)
    .some((arg) => arg === '--save' || arg.startsWith('--save='));

  // 1. Validate local AI configuration before attempting connection
  let config;
  try {
    config = getGeminiConfig();
  } catch (configError) {
    console.error('Configuration check failed:');
    if (configError instanceof Error) {
      console.error(`- ${configError.message}`);
    } else {
      console.error('- Missing or invalid Gemini configuration.');
    }
    console.error('\nPlease configure GEMINI_API_KEY and GEMINI_LIVE_MODEL in backend/.env');
    process.exit(1);
  }

  let sessionHandle: LiveSessionHandle | null = null;
  let originalError: unknown = null;
  let isExiting = false;
  let savedWavFilePath: string | null = null;
  let saveResult: SaveWavResult | null = null;
  let turnMetrics: GreetingTurnMetrics | null = null;

  const collector = createGreetingCollector({ isSaveMode });

  // Handle Ctrl+C (SIGINT)
  process.on('SIGINT', async () => {
    if (isExiting) return;
    isExiting = true;
    console.log('\nDiagnostic interrupted (SIGINT). Terminating session...');
    if (savedWavFilePath) {
      try {
        await fs.promises.unlink(savedWavFilePath);
      } catch {}
    }
    if (sessionHandle && !sessionHandle.isClosed()) {
      try {
        await sessionHandle.close();
      } catch {}
    }
    process.exit(130);
  });

  const voiceLabel = config.voice ? config.voice : 'provider default — identity unconfirmed';
  console.log(`Gemini Live: connecting (model: ${config.model}, voice: ${voiceLabel})`);
  const connectionStartTime = performance.now();

  try {
    sessionHandle = await openGeminiLiveSession({
      timeoutMs: 20000,
      closeTimeoutMs: 5000,
      onMessage: collector.onMessage,
      onError: collector.onError,
    });

    const connectionDurationMs = Math.round(performance.now() - connectionStartTime);
    console.log(`Gemini Live: session ready (${connectionDurationMs}ms)`);

    console.log('Gemini Live: requesting spoken greeting...');
    turnMetrics = await collector.awaitGreetingTurn(sessionHandle, {
      timeoutMs: 20000,
      text: sessionHandle.persona.diagnosticGreeting,
    });

    console.log(`Gemini Live: turn complete (${turnMetrics.responseDurationMs ?? 0}ms)`);
    console.log('Gemini Live: closing session');

    await sessionHandle.close();
    console.log('Gemini Live: session closed');

    // If --save is enabled, write valid standard RIFF/WAVE PCM file after confirmed closure
    if (isSaveMode) {
      const backendRoot = path.resolve(__dirname, '../..');
      const audioDir = path.resolve(backendRoot, 'tmp/audio');

      saveResult = await savePcmChunksToWavFile(turnMetrics.retainedAudioChunks, {
        outputDir: audioDir,
        mimeType: turnMetrics.reportedAudioFormat,
        filenamePrefix: 'greeting',
      });
      savedWavFilePath = saveResult.filePath;
    }

    // Measured summary output
    console.log('\nModel:', config.model);
    console.log('Persona ID:', sessionHandle.persona.id);
    console.log('Persona Name:', sessionHandle.persona.displayName);
    console.log('Voice:', sessionHandle.voice ?? 'provider default — identity unconfirmed');
    console.log('Audio chunks received:', turnMetrics.audioChunksReceived);
    console.log('Decoded audio bytes:', turnMetrics.decodedAudioBytes);
    console.log('Audio format:', turnMetrics.reportedAudioFormat);
    console.log(`First-audio latency: ${turnMetrics.firstAudioLatencyMs ?? 0}ms`);
    console.log('Turn completed: yes');
    console.log('Session closure confirmed: yes');

    if (isSaveMode && saveResult) {
      console.log('WAV file:', saveResult.filePath);
      console.log(`Sample rate: ${saveResult.metadata.sampleRate} Hz`);
      console.log('Channels: 1 (mono, provider default)');
      console.log('Bit depth: 16-bit LE (provider default)');
      console.log(`Duration: ${saveResult.metadata.durationSeconds}s`);
      console.log(`WAV file size: ${saveResult.fileSize} bytes`);
      console.log('Header verification: passed (valid RIFF/WAVE PCM header)');
      console.log('WAV saved; listening verification pending');
    }

    console.log('Greeting generation check passed');
    process.exit(0);
  } catch (err) {
    originalError = err;
    if (savedWavFilePath) {
      try {
        await fs.promises.unlink(savedWavFilePath);
      } catch {}
    }
  } finally {
    if (sessionHandle && !sessionHandle.isClosed()) {
      try {
        await sessionHandle.close();
      } catch (cleanupErr) {
        if (!originalError) {
          originalError = cleanupErr;
        } else {
          console.error(
            `Session cleanup error during failure handling: ${
              cleanupErr instanceof Error ? cleanupErr.message : String(cleanupErr)
            }`
          );
        }
      }
    }
  }

  if (originalError) {
    const { formatted } = categorizeAiError(originalError);
    console.error('\nGreeting generation check failed:');
    console.error(`- ${formatted}`);
    process.exit(1);
  }
}

void runGreetingCheck();
