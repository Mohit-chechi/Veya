export type DatabaseConfig = {
  uri: string;
  dbName: string;
};

/**
 * Retrieves and validates MongoDB configuration lazily when saved conversations
 * or read APIs are initialized.
 *
 * Keeping validation lazy allows /api/health and offline suites to run without
 * requiring a MongoDB connection.
 */
export function getDatabaseConfig(): DatabaseConfig {
  const rawUri = process.env.MONGODB_URI;
  const rawDbName = process.env.MONGODB_DB_NAME;

  const uri = rawUri ? rawUri.trim() : '';
  const dbName = rawDbName ? rawDbName.trim() : '';

  const missing: string[] = [];
  if (!uri) {
    missing.push('MONGODB_URI');
  }
  if (!dbName) {
    missing.push('MONGODB_DB_NAME');
  }

  if (missing.length > 0) {
    throw new Error(
      `MongoDB configuration error: Missing or blank required setting(s): ${missing.join(
        ', '
      )}. Please set them in your backend/.env file.`
    );
  }

  if (!uri.startsWith('mongodb://') && !uri.startsWith('mongodb+srv://')) {
    throw new Error(
      'MongoDB configuration error: MONGODB_URI must start with "mongodb://" or "mongodb+srv://".'
    );
  }

  try {
    new URL(uri);
  } catch {
    throw new Error(
      'MongoDB configuration error: MONGODB_URI is not a valid connection URI.'
    );
  }

  if (/[/\\. "$*<>:|?\s]/.test(dbName) || dbName.length > 63) {
    throw new Error(
      'MongoDB configuration error: MONGODB_DB_NAME contains invalid characters or exceeds 63 bytes.'
    );
  }

  return { uri, dbName };
}
