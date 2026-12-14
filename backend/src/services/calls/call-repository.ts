import * as fs from 'node:fs';
import { ObjectId, Filter } from 'mongodb';
import { CallRecordDocument, DatabaseContext, getDatabaseContext } from '../db/mongo-client';
import { CallRecord, SummaryState, TranscriptEntry } from './call-types';

export interface PaginatedCallsResult {
  calls: CallRecord[];
  nextCursor: string | null;
}

export interface GridFsDownloadHandle {
  length: number;
  filename: string;
  stream: NodeJS.ReadableStream;
}

export interface CallStore {
  createActiveCall(record: CallRecord): Promise<void>;
  finalizeCallRecord(record: CallRecord): Promise<void>;
  saveTranscriptEntries(callId: string, entries: TranscriptEntry[]): Promise<void>;
  updateCallSummary(
    callId: string,
    summaryState: SummaryState,
    summary: string | null
  ): Promise<void>;
  uploadWavToGridFs(
    wavFilePath: string,
    filename: string,
    metadata: Record<string, unknown>
  ): Promise<string>;
  listCalls(limit: number, cursor?: string): Promise<PaginatedCallsResult>;
  getCallById(callId: string): Promise<CallRecord | null>;
  getCallTranscript(callId: string): Promise<TranscriptEntry[]>;
  openAudioDownload(fileId: string): Promise<GridFsDownloadHandle | null>;
  deleteCall?(callId: string): Promise<boolean>;
}

interface EncodedCursor {
  startedAt: string;
  id: string;
}

export function encodeCallCursor(startedAt: Date, id: ObjectId): string {
  const payload: EncodedCursor = {
    startedAt: startedAt.toISOString(),
    id: id.toHexString(),
  };
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

export function decodeCallCursor(cursor: string): { startedAt: Date; id: ObjectId } {
  let decoded: unknown;
  try {
    const json = Buffer.from(cursor, 'base64url').toString('utf8');
    decoded = JSON.parse(json);
  } catch {
    throw new Error('Invalid pagination cursor format.');
  }

  if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded)) {
    throw new Error('Invalid pagination cursor payload.');
  }

  const obj = decoded as Record<string, unknown>;
  if (typeof obj.startedAt !== 'string' || typeof obj.id !== 'string') {
    throw new Error('Invalid pagination cursor fields.');
  }

  const date = new Date(obj.startedAt);
  if (Number.isNaN(date.getTime()) || !ObjectId.isValid(obj.id)) {
    throw new Error('Invalid pagination cursor timestamp or identifier.');
  }

  return { startedAt: date, id: new ObjectId(obj.id) };
}

function stripMongoId<T extends { _id?: unknown }>(doc: T): Omit<T, '_id'> {
  const { _id: _removed, ...rest } = doc;
  return rest;
}

/**
 * MongoDB repository implementation backing saved calls, transcripts, and GridFS WAV audio.
 */
export class MongoCallRepository implements CallStore {
  private readonly getContext: () => Promise<DatabaseContext>;

  constructor(getContextFn: () => Promise<DatabaseContext> = getDatabaseContext) {
    this.getContext = getContextFn;
  }

  public async createActiveCall(record: CallRecord): Promise<void> {
    const { calls } = await this.getContext();
    await calls.insertOne({ ...record });
  }

  public async finalizeCallRecord(record: CallRecord): Promise<void> {
    const { calls } = await this.getContext();
    const { createdAt, ...updatable } = record;
    await calls.updateOne(
      { callId: record.callId },
      {
        $set: updatable,
        $setOnInsert: { createdAt },
      },
      { upsert: true }
    );
  }

  public async saveTranscriptEntries(
    callId: string,
    entries: TranscriptEntry[]
  ): Promise<void> {
    if (entries.length === 0) return;
    const { transcriptEntries } = await this.getContext();
    // Idempotent replace for this callId in case of retry
    await transcriptEntries.deleteMany({ callId });
    await transcriptEntries.insertMany(entries.map((entry) => ({ ...entry })), {
      ordered: true,
    });
  }

  public async updateCallSummary(
    callId: string,
    summaryState: SummaryState,
    summary: string | null
  ): Promise<void> {
    const { calls } = await this.getContext();
    await calls.updateOne(
      { callId },
      {
        $set: {
          summaryState,
          summary,
          updatedAt: new Date(),
        },
      }
    );
  }

  public async uploadWavToGridFs(
    wavFilePath: string,
    filename: string,
    metadata: Record<string, unknown>
  ): Promise<string> {
    const { audioBucket } = await this.getContext();

    return new Promise<string>((resolve, reject) => {
      const readStream = fs.createReadStream(wavFilePath, { highWaterMark: 64 * 1024 });
      const uploadStream = audioBucket.openUploadStream(filename, {
        metadata: {
          ...metadata,
          contentType: 'audio/wav',
        },
      });

      let settled = false;
      const fail = (err: unknown) => {
        if (settled) return;
        settled = true;
        readStream.destroy();
        uploadStream.destroy();
        reject(err instanceof Error ? err : new Error(String(err)));
      };

      readStream.once('error', fail);
      uploadStream.once('error', fail);
      uploadStream.once('finish', () => {
        if (settled) return;
        settled = true;
        resolve(uploadStream.id.toHexString());
      });

      readStream.pipe(uploadStream);
    });
  }

  public async listCalls(limit: number, cursor?: string): Promise<PaginatedCallsResult> {
    const { calls } = await this.getContext();

    const filter: Filter<CallRecordDocument> = {};
    if (cursor) {
      const parsed = decodeCallCursor(cursor);
      filter.$or = [
        { startedAt: { $lt: parsed.startedAt } },
        { startedAt: parsed.startedAt, _id: { $lt: parsed.id } },
      ];
    }

    const docs = await calls
      .find(filter)
      .sort({ startedAt: -1, _id: -1 })
      .limit(limit + 1)
      .toArray();

    let nextCursor: string | null = null;
    if (docs.length > limit) {
      docs.pop();
      const last = docs[docs.length - 1];
      if (last && last._id) {
        nextCursor = encodeCallCursor(last.startedAt, last._id);
      }
    }

    return {
      calls: docs.map((doc) => stripMongoId(doc)),
      nextCursor,
    };
  }

  public async getCallById(callId: string): Promise<CallRecord | null> {
    const { calls } = await this.getContext();
    const doc = await calls.findOne({ callId });
    return doc ? stripMongoId(doc) : null;
  }

  public async getCallTranscript(callId: string): Promise<TranscriptEntry[]> {
    const { transcriptEntries } = await this.getContext();
    const docs = await transcriptEntries
      .find({ callId })
      .sort({ arrivalOrder: 1 })
      .toArray();
    return docs.map((doc) => stripMongoId(doc));
  }

  public async openAudioDownload(fileId: string): Promise<GridFsDownloadHandle | null> {
    if (!ObjectId.isValid(fileId)) {
      return null;
    }
    const { audioBucket } = await this.getContext();
    const objectId = new ObjectId(fileId);
    const files = await audioBucket.find({ _id: objectId }).limit(1).toArray();
    if (files.length === 0) {
      return null;
    }
    const file = files[0];
    return {
      length: file.length,
      filename: file.filename,
      stream: audioBucket.openDownloadStream(objectId),
    };
  }

  public async deleteCall(callId: string): Promise<boolean> {
    const { calls, transcriptEntries, audioBucket } = await this.getContext();
    const existing = await calls.findOne({ callId });
    if (!existing) {
      return false;
    }

    for (const fileId of [existing.callerAudio?.fileId, existing.assistantAudio?.fileId]) {
      if (fileId && ObjectId.isValid(fileId)) {
        try {
          await audioBucket.delete(new ObjectId(fileId));
        } catch {
          // Ignore missing GridFS entries so call cleanup remains idempotent
        }
      }
    }

    await transcriptEntries.deleteMany({ callId });
    await calls.deleteOne({ callId });
    return true;
  }
}

export const callRepository = new MongoCallRepository();
