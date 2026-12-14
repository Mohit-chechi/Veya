import { GoogleGenAI } from '@google/genai';
import { getGeminiConfig } from '../../config/ai';

export interface GeminiClientInstance {
  client: GoogleGenAI;
  model: string;
  voice?: string;
  summaryModel: string;
}

/**
 * Creates and returns a configured Gemini SDK client and selected model identifier.
 *
 * This function lazily loads and validates the Gemini configuration upon invocation.
 * Merely importing this module does not trigger validation or make network requests.
 *
 * @returns {GeminiClientInstance} Object containing initialized SDK client and model string.
 * @throws {Error} if required Gemini configuration is missing or blank.
 */
export function createGeminiClient(): GeminiClientInstance {
  const config = getGeminiConfig();

  const client = new GoogleGenAI({
    apiKey: config.apiKey,
  });

  return {
    client,
    model: config.model,
    ...(config.voice ? { voice: config.voice } : {}),
    summaryModel: config.summaryModel,
  };
}
