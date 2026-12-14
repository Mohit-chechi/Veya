export type GeminiConfig = {
  apiKey: string;
  model: string;
  /** Optional prebuilt voice identifier for speech synthesis (e.g. 'Puck', 'Kore', 'Aoede'). */
  voice?: string;
  /** Model identifier used for post-call summary generation. */
  summaryModel: string;
};

const DEFAULT_SUMMARY_MODEL = 'gemini-3.1-flash-lite-preview';

/**
 * Retrieves and validates Gemini configuration from environment variables.
 *
 * Validation is performed lazily when this function is invoked, allowing
 * other services (like the health endpoint) to operate without requiring
 * Gemini credentials to be configured at startup.
 *
 * @throws {Error} if GEMINI_API_KEY or GEMINI_LIVE_MODEL is missing or blank.
 */
export function getGeminiConfig(): GeminiConfig {
  const rawApiKey = process.env.GEMINI_API_KEY;
  const rawModel = process.env.GEMINI_LIVE_MODEL;
  const rawVoice = process.env.GEMINI_VOICE;
  const rawSummaryModel = process.env.GEMINI_SUMMARY_MODEL;

  const apiKey = rawApiKey ? rawApiKey.trim() : '';
  const model = rawModel ? rawModel.trim() : '';
  const voice = rawVoice && rawVoice.trim() ? rawVoice.trim() : undefined;
  const summaryModel =
    rawSummaryModel && rawSummaryModel.trim()
      ? rawSummaryModel.trim()
      : DEFAULT_SUMMARY_MODEL;

  const missingSettings: string[] = [];

  if (!apiKey) {
    missingSettings.push('GEMINI_API_KEY');
  }
  if (!model) {
    missingSettings.push('GEMINI_LIVE_MODEL');
  }

  if (missingSettings.length > 0) {
    throw new Error(
      `Gemini configuration error: Missing or blank required setting(s): ${missingSettings.join(
        ', '
      )}. Please set them in your backend/.env file.`
    );
  }

  return {
    apiKey,
    model,
    ...(voice ? { voice } : {}),
    summaryModel,
  };
}
