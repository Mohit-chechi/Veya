import { Collection, Db, GridFSBucket, MongoClient, ObjectId } from 'mongodb';
import { getDatabaseConfig } from '../../config/database';
import { logger } from '../../utils/logger';
import { CallRecord, TranscriptEntry } from '../calls/call-types';

export interface CallRecordDocument extends CallRecord {
  _id?: ObjectId;
}

export interface TranscriptEntryDocument extends TranscriptEntry {
  _id?: ObjectId;
}

export interface DatabaseContext {
  client: MongoClient;
  db: Db;
  calls: Collection<CallRecordDocument>;
  transcriptEntries: Collection<TranscriptEntryDocument>;
  audioBucket: GridFSBucket;
}

let activeContext: DatabaseContext | null = null;
let connectPromise: Promise<DatabaseContext> | null = null;

/**
 * Ensures indexes exist for saved conversations collections.
 */
export async function ensureCallIndexes(
  calls: Collection<CallRecordDocument>,
  transcriptEntries: Collection<TranscriptEntryDocument>
): Promise<void> {
  await calls.createIndex({ callId: 1 }, { unique: true, name: 'idx_calls_callId_unique' });
  await calls.createIndex(
    { startedAt: -1, _id: -1 },
    { name: 'idx_calls_newest_first' }
  );
  await transcriptEntries.createIndex(
    { callId: 1, arrivalOrder: 1 },
    { unique: true, name: 'idx_transcript_callId_order' }
  );
}

/**
 * Connects and returns the reusable process-wide MongoClient context.
 * Validates MONGODB_URI and MONGODB_DB_NAME on initialization.
 */
export async function getDatabaseContext(): Promise<DatabaseContext> {
  if (activeContext) {
    return activeContext;
  }
  if (connectPromise) {
    return connectPromise;
  }

  connectPromise = (async () => {
    const { uri, dbName } = getDatabaseConfig();
    const client = new MongoClient(uri, {
      serverSelectionTimeoutMS: 5000,
      connectTimeoutMS: 5000,
    });

    try {
      await client.connect();
      const db = client.db(dbName);
      const calls = db.collection<CallRecordDocument>('calls');
      const transcriptEntries = db.collection<TranscriptEntryDocument>('call_transcript_entries');
      const audioBucket = new GridFSBucket(db, { bucketName: 'call_audio' });

      await ensureCallIndexes(calls, transcriptEntries);

      const ctx: DatabaseContext = {
        client,
        db,
        calls,
        transcriptEntries,
        audioBucket,
      };
      activeContext = ctx;
      logger.info({ dbName }, 'Connected to MongoDB for CallSathi saved conversations');
      return ctx;
    } catch (err) {
      try {
        await client.close();
      } catch {}
      throw err;
    } finally {
      connectPromise = null;
    }
  })();

  return connectPromise;
}

/**
 * Closes the reusable MongoClient during backend shutdown. Idempotent.
 */
export async function closeDatabase(): Promise<void> {
  const pending = connectPromise;
  if (pending) {
    try {
      await pending;
    } catch {}
  }

  const ctx = activeContext;
  activeContext = null;
  if (ctx) {
    await ctx.client.close();
    logger.info('Closed MongoDB client cleanly');
  }
}
