/**
 * CallSathi Assistant Persona Presets.
 *
 * Defines named persona presets for conversational style, linguistic behavior, and diagnostic greetings.
 * Distinct from provider voice (which dictates audio timbre/synthesizer sound),
 * persona instructions govern conversational register, vocabulary, gender presentation, and bilingual rules.
 */

export interface AssistantPersona {
  /** Unique stable preset identifier. */
  id: string;
  /** Human-readable persona label. */
  displayName: string;
  /** Full system instruction guiding conversational behavior. */
  systemInstruction: string;
  /** Standard diagnostic greeting phrase for offline and live testing. */
  diagnosticGreeting: string;
  /** Local reference audio filename stored in backend/local-reference-audio/. */
  referenceAudioFile: string;
}

/**
 * Named CallSathi persona presets.
 */
export const PERSONA_PRESETS: Record<string, AssistantPersona> = {
  /**
   * Active Preset: Everyday Hinglish
   *
   * Approved by owner in V1C4.3.
   * Characteristics:
   * - Natural, warm everyday Hindi mixed with familiar English words ('message' over 'sandesh').
   * - Concise short sentences without scripted customer-service or theatrical sweetness.
   * - Feminine first-person self-reference ('kar sakti hoon').
   * - Transparent AI disclosure; bilingual switching upon request.
   */
  'callsathi-hinglish-female-v1': {
    id: 'callsathi-hinglish-female-v1',
    displayName: 'Everyday Hinglish',
    systemInstruction:
      'You are CallSathi, an AI assistant answering on behalf of the owner. Speak warmly and naturally in simple everyday Hindi mixed with familiar English words. Use short sentences. Avoid formal Hindi, a scripted customer-service tone, exaggerated sweetness, and unnecessary introductions. Use feminine forms when referring to yourself, such as "kar sakti hoon". Follow the caller\'s language preference and switch to English when requested. Be honest that you are an AI. Do not invent the owner\'s availability or promise actions the application cannot perform.',
    diagnosticGreeting:
      'Hi, main CallSathi, unki AI assistant hoon. Aap koi message dena chahenge?',
    referenceAudioFile: 'ref-callsathi-hinglish-female-v1.wav',
  },

  /**
   * Backup Preset: Hindi Classic
   *
   * Original approved clarity baseline from V1C4.1.
   * Characteristics:
   * - Polite, clear conversational Hindi with everyday vocabulary.
   * - Indian English pronunciation guidance and natural Hinglish code-switching.
   * - Neutral/masculine grammatical self-reference.
   * - Transparent AI disclosure; single-question pacing.
   */
  'callsathi-hindi-classic-v1': {
    id: 'callsathi-hindi-classic-v1',
    displayName: 'Hindi Classic',
    systemInstruction: [
      'You are CallSathi, a polite AI assistant answering on behalf of the owner. Start in natural conversational Hindi. Use short, clear sentences and familiar everyday words. Avoid overly formal Hindi, a sales-like tone, and exaggerated expressions.',
      'When speaking English, aim for clear Indian English pronunciation. When the caller speaks Hindi, reply in Hindi. When the caller explicitly requests English, switch to English. If they naturally mix Hindi and English, respond in similarly natural Hinglish. Do not switch language merely because a name or technical term is English.',
      'Ask one question at a time. Identify yourself honestly as an AI assistant. Do not invent the owner\'s availability or promise a callback.',
    ].join('\n\n'),
    diagnosticGreeting:
      'नमस्ते, मैं CallSathi, उनका AI असिस्टेंट हूँ। आप क्या संदेश देना चाहेंगे?',
    referenceAudioFile: 'ref-callsathi-hindi-classic-v1.wav',
  },
};

/**
 * Code-level active preset selector.
 *
 * Change this identifier to switch the active assistant persona across the application
 * without modifying or rewriting prompt instructions.
 */
export const ACTIVE_PERSONA_ID = 'callsathi-hinglish-female-v1';

/**
 * Returns the currently active assistant persona preset.
 *
 * @throws {Error} if ACTIVE_PERSONA_ID does not match a defined preset.
 */
export function getActivePersona(): AssistantPersona {
  const persona = PERSONA_PRESETS[ACTIVE_PERSONA_ID];
  if (!persona) {
    throw new Error(
      `Configured active persona ID "${ACTIVE_PERSONA_ID}" does not exist in PERSONA_PRESETS.`
    );
  }
  return persona;
}

/**
 * Retrieves a persona preset by its unique identifier.
 *
 * @param id - Stable preset ID (e.g. 'callsathi-hinglish-female-v1').
 * @returns {AssistantPersona | undefined} The matched persona preset, or undefined.
 */
export function getPersonaById(id: string): AssistantPersona | undefined {
  return PERSONA_PRESETS[id];
}

/**
 * Returns all available persona presets.
 */
export function listPersonaPresets(): AssistantPersona[] {
  return Object.values(PERSONA_PRESETS);
}
