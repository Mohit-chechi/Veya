import '../config/env'; // Loads dotenv and validates base server environment
import { getGeminiConfig } from '../config/ai';
import { openGeminiLiveSession, LiveSessionHandle } from '../services/ai/gemini-live.service';
import { categorizeAiError } from '../utils/error-safety';

async function runCheck(): Promise<void> {
  // 1. Validate local AI configuration before attempting any connection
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
  let isExiting = false;

  // Handle Ctrl+C (SIGINT)
  process.on('SIGINT', async () => {
    if (isExiting) return;
    isExiting = true;
    console.log('\nDiagnostic interrupted (SIGINT). Terminating session...');
    if (sessionHandle && !sessionHandle.isClosed()) {
      try {
        await sessionHandle.close();
      } catch {}
    }
    process.exit(130);
  });

  const startTime = Date.now();
  console.log(`Gemini Live: connecting (model: ${config.model})`);

  try {
    sessionHandle = await openGeminiLiveSession({
      timeoutMs: 20000,
      closeTimeoutMs: 5000,
    });

    const connectDurationMs = Date.now() - startTime;
    console.log(`Gemini Live: session ready (${connectDurationMs}ms)`);

    console.log('Gemini Live: closing session');
    await sessionHandle.close();
    console.log('Gemini Live: session closed');

    console.log('Connection check passed');
    process.exit(0);
  } catch (error) {
    const { formatted } = categorizeAiError(error);
    console.error('\nConnection check failed:');
    console.error(`- ${formatted}`);
    process.exit(1);
  }
}

void runCheck();
