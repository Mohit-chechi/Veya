import {
  DEFAULT_LANGUAGE_MODE,
  DEFAULT_OWNER_SETTINGS,
  OwnerReceptionistSettings,
  getPersonaById,
  isValidLanguageMode,
} from '../../config/assistant-persona';
import { DatabaseContext, getDatabaseContext } from '../db/mongo-client';

export interface AssistantSettingsDto extends OwnerReceptionistSettings {
  updatedAt: string | null;
}

interface AssistantSettingsDocument extends OwnerReceptionistSettings {
  _id: string;
  updatedAt: Date;
}

export class SettingsValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SettingsValidationError';
  }
}

export interface SettingsStore {
  getSettings(): Promise<AssistantSettingsDto>;
  updateSettings(input: OwnerReceptionistSettings): Promise<AssistantSettingsDto>;
}

const SETTINGS_DOC_ID = 'default';
const MAX_OWNER_NAME_LENGTH = 60;
const MAX_NOTE_LENGTH = 240;

function sanitizeText(value: unknown, fieldName: string, maxLength: number): string {
  if (value === undefined || value === null) {
    return '';
  }
  if (typeof value !== 'string') {
    throw new SettingsValidationError(`Field "${fieldName}" must be a string.`);
  }
  // Strip control characters and collapse runs of internal whitespace/newlines
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
  if (cleaned.length > maxLength) {
    throw new SettingsValidationError(
      `Field "${fieldName}" must be at most ${maxLength} characters (received ${cleaned.length}).`
    );
  }
  return cleaned;
}

export function validateSettingsPayload(raw: unknown): OwnerReceptionistSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new SettingsValidationError('Settings payload must be a JSON object.');
  }

  const obj = raw as Record<string, unknown>;
  const ownerName = sanitizeText(obj.ownerName, 'ownerName', MAX_OWNER_NAME_LENGTH);
  const ownerAvailability = sanitizeText(
    obj.ownerAvailability,
    'ownerAvailability',
    MAX_NOTE_LENGTH
  );
  const callbackNote = sanitizeText(obj.callbackNote, 'callbackNote', MAX_NOTE_LENGTH);

  const rawPersona =
    obj.activePersonaId === undefined
      ? DEFAULT_OWNER_SETTINGS.activePersonaId
      : obj.activePersonaId;

  if (typeof rawPersona !== 'string' || !getPersonaById(rawPersona.trim())) {
    throw new SettingsValidationError(
      'Field "activePersonaId" must match a supported assistant persona preset.'
    );
  }

  const rawLanguageMode =
    obj.languageMode === undefined ? DEFAULT_LANGUAGE_MODE : obj.languageMode;
  if (!isValidLanguageMode(rawLanguageMode)) {
    throw new SettingsValidationError(
      'Field "languageMode" must be one of: hinglish_unless_requested, strict_hindi_hinglish, adaptive_mirror.'
    );
  }

  return {
    ownerName,
    ownerAvailability,
    callbackNote,
    activePersonaId: rawPersona.trim(),
    languageMode: rawLanguageMode,
  };
}

export class MongoSettingsRepository implements SettingsStore {
  constructor(
    private readonly getContext: () => Promise<DatabaseContext> = getDatabaseContext
  ) {}

  public async getSettings(): Promise<AssistantSettingsDto> {
    const ctx = await this.getContext();
    const doc = await ctx.db
      .collection<AssistantSettingsDocument>('assistant_settings')
      .findOne({ _id: SETTINGS_DOC_ID });

    if (!doc) {
      return {
        ...DEFAULT_OWNER_SETTINGS,
        updatedAt: null,
      };
    }

    const personaValid = Boolean(getPersonaById(doc.activePersonaId));
    return {
      ownerName: typeof doc.ownerName === 'string' ? doc.ownerName : '',
      ownerAvailability: typeof doc.ownerAvailability === 'string' ? doc.ownerAvailability : '',
      callbackNote: typeof doc.callbackNote === 'string' ? doc.callbackNote : '',
      activePersonaId: personaValid
        ? doc.activePersonaId
        : DEFAULT_OWNER_SETTINGS.activePersonaId,
      languageMode: isValidLanguageMode(doc.languageMode)
        ? doc.languageMode
        : DEFAULT_LANGUAGE_MODE,
      updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : null,
    };
  }

  public async updateSettings(input: OwnerReceptionistSettings): Promise<AssistantSettingsDto> {
    const validated = validateSettingsPayload(input);
    const ctx = await this.getContext();
    const now = new Date();

    await ctx.db.collection<AssistantSettingsDocument>('assistant_settings').updateOne(
      { _id: SETTINGS_DOC_ID },
      {
        $set: {
          ownerName: validated.ownerName,
          ownerAvailability: validated.ownerAvailability,
          callbackNote: validated.callbackNote,
          activePersonaId: validated.activePersonaId,
          languageMode: validated.languageMode,
          updatedAt: now,
        },
      },
      { upsert: true }
    );

    return {
      ...validated,
      updatedAt: now.toISOString(),
    };
  }
}

export const settingsRepository = new MongoSettingsRepository();
