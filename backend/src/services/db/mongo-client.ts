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

interface SharedClientEntry {
  client: MongoClient | null;
  connecting: Promise<MongoClient> | null;
  isReplicaSet?: boolean;
}

const sharedClients = new Map<string, SharedClientEntry>();

/**
 * Returns a single reusable MongoClient per unique URI across CallSathi and Veya.
 * In standard single-cluster deployments both subsystems share exactly one client pool.
 */
export async function getSharedMongoClient(uri: string): Promise<MongoClient> {
  let entry = sharedClients.get(uri);
  if (!entry) {
    entry = { client: null, connecting: null };
    sharedClients.set(uri, entry);
  }
  if (entry.client) {
    return entry.client;
  }
  if (entry.connecting) {
    return entry.connecting;
  }

  const target = entry;
  const attempt = (async () => {
    const client = new MongoClient(uri, {
      serverSelectionTimeoutMS: 5000,
      connectTimeoutMS: 5000,
    });
    try {
      await client.connect();
      target.client = client;
      return client;
    } catch (err) {
      try {
        await client.close();
      } catch {}
      throw err;
    }
  })();

  target.connecting = attempt;
  void attempt.finally(() => {
    if (target.connecting === attempt) {
      target.connecting = null;
    }
  });
  return attempt;
}

/** Checks and caches whether the connected MongoDB deployment is a replica set / mongos. */
export async function detectReplicaSet(db: Db, uriKey?: string): Promise<boolean> {
  const entry = uriKey ? sharedClients.get(uriKey) : undefined;
  if (entry?.isReplicaSet !== undefined) {
    return entry.isReplicaSet;
  }
  try {
    const info = await db.admin().command({ hello: 1 });
    const replica = Boolean(info?.setName) || info?.msg === 'isdbgrid';
    if (entry) entry.isReplicaSet = replica;
    return replica;
  } catch {
    if (entry) entry.isReplicaSet = false;
    return false;
  }
}

/** Closes every pooled MongoClient during graceful shutdown or test teardown. Idempotent. */
export async function closeAllMongoClients(): Promise<void> {
  activeContext = null;
  connectPromise = null;
  const entries = [...sharedClients.values()];
  sharedClients.clear();
  for (const entry of entries) {
    if (entry.connecting) {
      try {
        await entry.connecting;
      } catch {}
    }
    if (entry.client) {
      try {
        await entry.client.close();
      } catch {}
      entry.client = null;
    }
  }
  logger.info('Closed shared MongoDB client pool cleanly');
}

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
    const client = await getSharedMongoClient(uri);

    try {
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

  activeContext = null;
  await closeAllMongoClients();
}
