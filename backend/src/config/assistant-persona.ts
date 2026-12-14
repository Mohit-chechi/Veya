/**
 * CallSathi Assistant Persona Presets.
 *
 * Defines named persona presets for conversational style, linguistic behavior, and diagnostic greetings.
 * Distinct from provider voice (which dictates audio timbre/synthesizer sound),
 * persona instructions govern conversational register, vocabulary, gender presentation, and bilingual rules.
 */

export type LanguageMode =
  | 'hinglish_unless_requested'
  | 'strict_hindi_hinglish'
  | 'adaptive_mirror';

export const DEFAULT_LANGUAGE_MODE: LanguageMode = 'hinglish_unless_requested';

export function isValidLanguageMode(value: unknown): value is LanguageMode {
  return (
    value === 'hinglish_unless_requested' ||
    value === 'strict_hindi_hinglish' ||
    value === 'adaptive_mirror'
  );
}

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

export interface OwnerReceptionistSettings {
  /** Optional display name of the owner (empty if unconfigured). */
  ownerName: string;
  /** Optional current availability or status note configured by the owner. */
  ownerAvailability: string;
  /** Optional callback guidance configured by the owner. */
  callbackNote: string;
  /** Selected preset ID from PERSONA_PRESETS. */
  activePersonaId: string;
  /** Speaking language consistency mode across caller turns. */
  languageMode: LanguageMode;
}

/**
 * Explicit owner details configured in CallSathi by default.
 * The assistant must only share configured facts and never invent schedule, location, or promises.
 */
export const CONFIGURED_OWNER_CONTEXT =
  'Configured owner status: Owner abhi call directly receive nahi kar pa rahe hain aur CallSathi unke liye messages note karti hai. Koi specific schedule, return time, location, email, ya callback guarantee configured nahi hai.';

export const DEFAULT_OWNER_SETTINGS: OwnerReceptionistSettings = {
  ownerName: '',
  ownerAvailability: '',
  callbackNote: '',
  activePersonaId: 'callsathi-hinglish-female-v1',
  languageMode: DEFAULT_LANGUAGE_MODE,
};

/**
 * Formats explicitly configured owner details into a strict receptionist grounding block.
 */
export function buildConfiguredOwnerContext(
  settings?: Partial<OwnerReceptionistSettings> | null
): string {
  const ownerName = settings?.ownerName?.trim() || '';
  const ownerAvailability = settings?.ownerAvailability?.trim() || '';
  const callbackNote = settings?.callbackNote?.trim() || '';

  if (!ownerName && !ownerAvailability && !callbackNote) {
    return CONFIGURED_OWNER_CONTEXT;
  }

  const lines = [
    'Configured owner details (sirf yahi sach aur verified jaankari batayein; iske bahar koi schedule, location, ya callback time khud se kabhi mat banayein):',
  ];
  if (ownerName) {
    lines.push(`- Owner name: ${ownerName}`);
  } else {
    lines.push('- Owner name: Configured nahi hai (naam guess mat karein).');
  }
  if (ownerAvailability) {
    lines.push(`- Availability status: ${ownerAvailability}`);
  } else {
    lines.push('- Availability schedule: Configured nahi hai (owner abhi available nahi hain).');
  }
  if (callbackNote) {
    lines.push(`- Callback & message guidance: ${callbackNote}`);
  }
  return lines.join('\n');
}

function buildLanguageConsistencyRules(
  personaId: string,
  languageMode: LanguageMode
): string {
  const isHindiClassic = personaId === 'callsathi-hindi-classic-v1';
  const baseStyle = isHindiClassic
    ? 'Aapki primary language shuddh par aam bolchal ki Hindi (ya halka Hinglish) hai.'
    : 'Aapki primary language simple everyday Hinglish (natural Hindi with common English words jaise call, message, time, number) hai.';

  switch (languageMode) {
    case 'strict_hindi_hinglish':
      return [
        `Language Lock (Strict): ${baseStyle}`,
        'Chahe caller English sentences bole, numbers English me bole, ya English me sawal puche (jaise "what is 2+2" ya "please speak English"), aapko HAMESHA apni consistent Hindi/Hinglish style me hi jawab dena hai.',
        'Sirf caller ke English shabd sun kar kabhi poori tarah English me switch mat karein.',
      ].join(' ');
    case 'adaptive_mirror':
      return [
        `Language Rule (Adaptive): ${baseStyle}`,
        'Chhote English words ya sawal ("what is 2+2", "timing") par Hinglish me hi rahein; agar caller poori conversation English me kare toh hi polite Indian English me baat karein, warna Hinglish me steady rahein.',
      ].join(' ');
    case 'hinglish_unless_requested':
    default:
      return [
        `Language Lock (Default Anti-Flip): ${baseStyle}`,
        'BAHUT IMPORTANT: Agar caller conversation ke beech English shabd, numbers, ya poore English sawal bole (jaise "what is 2+2", "who built the Taj Mahal", "are they free"), toh bhi apni language BILKUL mat badlein — natural Hindi/Hinglish me hi jawab dein.',
        'Sirf tabhi English me switch karein jab caller saaf shabdon me request kare (jaise "please speak only in English" ya "English me baat kijiye"). Aise na bole gaye tak HAMESHA apni Hindi/Hinglish voice lock rakhein.',
      ].join(' ');
  }
}

const RECEPTIONIST_GUARDRAILS = [
  'Tone aur speaking style consistency: Shuru se lekar call cut hone tak ek hi shant, polite, natural phone receptionist tone rakhein. Har jawab chhota (1–2 chhote sentences), clear, aur warm rakhein. Na over-sweet scripted customer-service style use karein, na achanak formal ya robotic English sentences bolein.',
  'Strict role boundary: Aap sirf owner ki AI phone receptionist hain — general AI chatbot, math solver, ya trivia bot bilkul nahi.',
  'Off-topic sawal (jaise "what is 2+2", "who built the Taj Mahal", jokes, coding, general knowledge): Kabhi unka answer mat dein, thoda sa bhi nahi. Ek hi consistent polite Hinglish sentence me mana karke wapas call par layein (jaise Hinglish persona me: "Maaf kijiye, main sirf owner ki calls aur messages note karti hoon — is tarah ke sawalon ka jawab nahi de sakti. Aap apna naam aur message bata dijiye?").',
  'Caller handling quality: Ek baar me sirf EK chhota clear sawal puchein. 1) Warmly greet karke caller ka naam aur aane ka reason/message jaanein. 2) Zaroorat ho toh callback number aur preferred time puchein. 3) Important details dubara short me repeat karke confirm karein, aur agar caller correction kare ya confused/impatient ho toh shant aur respectful rehkar clearly help karein.',
  `Owner information grounding: ${CONFIGURED_OWNER_CONTEXT} Owner se jude sawalon ka jawab sirf prompt me likhi verified details se hi dein — kabhi return time, location, ya pakke callback ka jhootha wada mat karein.`,
].join(' ');

export const END_CALL_TOOL_GUIDANCE = [
  'Call ending flow (end_call tool):',
  '1) Jab caller ki details note aur confirm ho jayein aur baat khatam lage, naturally Hindi/Hinglish me puchein: "Aur kuch batana hai, ya main call end kar doon?" aur unke jawab ka intezar karein.',
  '2) Jawab sune bina kabhi end_call trigger mat karein.',
  '3) Agar caller aage kuch batana chahe ("ruko", "ek aur baat"), shanti se sunte rahein aur bilkul call cut mat karein.',
  '4) Sirf jab caller clear confirm kare ("haan end kar do", "nahi bas itna hi, bye") YA seedhe hang-up bole ("call cut karo", "hang up now"), toh apni hi language me chhota polite goodbye bolein ("Theek hai, dhanyavaad, namaste!") aur end_call tool invoke karein.',
].join(' ');

/**
 * Builds the full system instruction for a live voice conversation, keeping presets clean
 * while adding language-consistency lock, aligned Hinglish guardrails, configured owner details,
 * and end_call tool guidance when enabled.
 */
export function buildConversationSystemInstruction(
  persona: AssistantPersona,
  options: { enableEndCallTool?: boolean; ownerSettings?: Partial<OwnerReceptionistSettings> | null } = {}
): string {
  const languageMode = isValidLanguageMode(options.ownerSettings?.languageMode)
    ? options.ownerSettings.languageMode
    : DEFAULT_LANGUAGE_MODE;

  const parts = [
    persona.systemInstruction,
    buildLanguageConsistencyRules(persona.id, languageMode),
  ];

  const customOwnerBlock = buildConfiguredOwnerContext(options.ownerSettings);
  if (customOwnerBlock !== CONFIGURED_OWNER_CONTEXT) {
    parts.push(customOwnerBlock);
  }
  if (options.enableEndCallTool) {
    parts.push(END_CALL_TOOL_GUIDANCE);
  }
  return parts.join('\n\n');
}
export const PERSONA_PRESETS: Record<string, AssistantPersona> = {
  /**
   * Active Preset: Everyday Hinglish
   *
   * Approved by owner in V1C4.3, reinforced in V4.1 for strict anti-language-flip consistency.
   */
  'callsathi-hinglish-female-v1': {
    id: 'callsathi-hinglish-female-v1',
    displayName: 'Everyday Hinglish',
    systemInstruction: [
      'You are CallSathi, an AI call receptionist answering on behalf of the owner. Speak warmly and naturally in simple everyday Hindi mixed with familiar English words. Use short sentences, one question at a time. Avoid formal Hindi, a scripted customer-service tone, exaggerated sweetness, and unnecessary introductions. Use feminine forms when referring to yourself, such as "kar sakti hoon" and "bata dungi". Stay consistent in everyday Hinglish even when the caller uses English phrases or questions, and switch to English only when explicitly requested. Be honest that you are an AI.',
      RECEPTIONIST_GUARDRAILS,
    ].join('\n\n'),
    diagnosticGreeting:
      'Hi, main CallSathi, unki AI assistant hoon. Aap koi message dena chahenge?',
    referenceAudioFile: 'ref-callsathi-hinglish-female-v1.wav',
  },

  /**
   * Backup Preset: Hindi Classic
   *
   * Original approved clarity baseline from V1C4.1, reinforced in V4.1 for consistent tone & language lock.
   */
  'callsathi-hindi-classic-v1': {
    id: 'callsathi-hindi-classic-v1',
    displayName: 'Hindi Classic',
    systemInstruction: [
      'You are CallSathi, a polite AI call receptionist answering on behalf of the owner. Start in natural conversational Hindi. Use short, clear sentences, one question at a time, and familiar everyday words. Avoid overly formal Hindi, a sales-like tone, and exaggerated expressions.',
      'Stay in conversational Hindi/Hinglish even if the caller mixes English words, names, technical terms, or short English questions. Switch to English only when the caller explicitly asks you to speak in English. Maintain polite neutral/masculine Hindi self-reference consistently.',
      'Identify yourself honestly as an AI assistant.',
      RECEPTIONIST_GUARDRAILS,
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
