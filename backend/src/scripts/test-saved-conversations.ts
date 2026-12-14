import http, { Server } from 'node:http';
import { AddressInfo } from 'node:net';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { randomUUID } from 'node:crypto';
import express from 'express';
import { WebSocket } from 'ws';
import { GridFSBucket, MongoClient } from 'mongodb';
import { getDatabaseConfig } from '../config/database';
import { SessionGateway } from '../services/session/session-gateway';
import {
  CallRecordDocument,
  TranscriptEntryDocument,
  ensureCallIndexes,
} from '../services/db/mongo-client';
import { CallStore, MongoCallRepository } from '../services/calls/call-repository';
import { CallRecord, TranscriptEntry } from '../services/calls/call-types';
import { createCallsRouter } from '../routes/calls.routes';
import { createSettingsRouter } from '../routes/settings.routes';
import { MongoSettingsRepository } from '../services/settings/settings-repository';
import { errorHandler } from '../middleware/error-handler';
import { notFoundHandler } from '../middleware/not-found';
import { parseWavHeader } from '../utils/wav';
import { OpenLiveSessionOptions } from '../services/ai/gemini-live.service';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

async function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForJsonMessage<T extends { type: string }>(
  ws: WebSocket,
  expectedType: string,
  timeoutMs = 5000
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`Timed out waiting for message type "${expectedType}"`));
    }, timeoutMs);

    const onMessage = (raw: Buffer | ArrayBuffer | Buffer[], isBinary: boolean) => {
      if (isBinary) return;
      try {
        const parsed = JSON.parse(raw.toString()) as { type: string };
        if (parsed.type === expectedType) {
          cleanup();
          resolve(parsed as T);
        }
      } catch {}
    };

    const onClose = (code: number, reason: Buffer) => {
      cleanup();
      reject(
        new Error(
          `WebSocket closed (${code}: ${reason.toString()}) while waiting for "${expectedType}"`
        )
      );
    };

    const cleanup = () => {
      clearTimeout(timer);
      ws.off('message', onMessage);
      ws.off('close', onClose);
    };

    ws.on('message', onMessage);
    ws.on('close', onClose);
  });
}

function makeTonePcm(sampleRate: number, frames: number, amplitude = 2000): Buffer {
  const buf = Buffer.alloc(frames * 2);
  for (let i = 0; i < frames; i++) {
    const val = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * amplitude);
    buf.writeInt16LE(val, i * 2);
  }
  return buf;
}

async function runSavedConversationsTests(): Promise<void> {
  console.log('=== CallSathi V3 Saved Conversations Test Suite ===\n');

  // 1. Lazy DB config validation test
  console.log('1. Testing lazy MongoDB configuration validation...');
  {
    const prevUri = process.env.MONGODB_URI;
    const prevDb = process.env.MONGODB_DB_NAME;
    try {
      delete process.env.MONGODB_URI;
      delete process.env.MONGODB_DB_NAME;
      let threwMissing = false;
      try {
        getDatabaseConfig();
      } catch (e) {
        threwMissing = e instanceof Error && e.message.includes('MONGODB_URI');
      }
      assert(threwMissing, 'Missing MongoDB env vars must throw clear config error');

      process.env.MONGODB_URI = 'http://not-mongo';
      process.env.MONGODB_DB_NAME = 'callsathi';
      let threwBadUri = false;
      try {
        getDatabaseConfig();
      } catch (e) {
        threwBadUri = e instanceof Error && e.message.includes('mongodb://');
      }
      assert(threwBadUri, 'Non-mongodb URI must be rejected');
      console.log('   Configuration validation passed.');
    } finally {
      if (prevUri !== undefined) process.env.MONGODB_URI = prevUri;
      else delete process.env.MONGODB_URI;
      if (prevDb !== undefined) process.env.MONGODB_DB_NAME = prevDb;
      else delete process.env.MONGODB_DB_NAME;
    }
  }

  // Connect to isolated test MongoDB database
  const testUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017';
  const testDbName = `callsathi_v3_test_${Date.now()}`;
  const client = new MongoClient(testUri, { serverSelectionTimeoutMS: 5000 });
  await client.connect();

  const db = client.db(testDbName);
  const calls = db.collection<CallRecordDocument>('calls');
  const transcriptEntries = db.collection<TranscriptEntryDocument>('call_transcript_entries');
  const audioBucket = new GridFSBucket(db, { bucketName: 'call_audio' });
  await ensureCallIndexes(calls, transcriptEntries);

  const testTempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'callsathi-v3-rec-'));
  const origin = 'http://localhost:5173';
  const testStore = new MongoCallRepository(async () => ({
    client,
    db,
    calls,
    transcriptEntries,
    audioBucket,
  }));

  let gateway: SessionGateway | null = null;
  let server: Server | null = null;

  try {
    // 2. Normal call end: full transcript, dual WAV recordings, summary, and Read APIs
    console.log('2. Testing normal end (user_end), transcriptions, dual WAVs, summary, and Read APIs...');
    {
      let providerCallbacks: OpenLiveSessionOptions | null = null;
      let providerClosedCount = 0;
      const replyPcm = makeTonePcm(24000, 2400, 3000); // 100 ms of 24kHz PCM

      gateway = new SessionGateway({
        allowedOrigin: origin,
        enabled: true,
        callStore: testStore,
        recordingsTempDir: testTempDir,
        summarizeCall: async ({ entries }) => ({
          state: 'complete',
          summary: `Caller asked about appointment; ${entries.length} transcript turns captured.`,
        }),
        openConversation: async (opts) => {
          providerCallbacks = opts;
          return {
            model: 'gemini-3.8-live-test',
            persona: { id: 'callsathi-hinglish-female-v1', displayName: 'Everyday Hinglish' },
            sendAudio: () => {},
            close: async () => {
              providerClosedCount++;
            },
          };
        },
      });

      const app = express();
      app.use('/api/calls', createCallsRouter({ enabled: true, callStore: testStore }));
      app.use(notFoundHandler);
      app.use(errorHandler);

      server = http.createServer(app);
      gateway.attachToServer(server);
      await new Promise<void>((r) => server!.listen(0, '127.0.0.1', () => r()));
      const port = (server.address() as AddressInfo).port;
      const baseUrl = `http://127.0.0.1:${port}`;
      const wsUrl = `ws://127.0.0.1:${port}/ws/session`;

      const ws = new WebSocket(wsUrl, { headers: { Origin: origin } });
      await waitForJsonMessage(ws, 'session.ready');

      ws.send(
        JSON.stringify({
          type: 'audio.start',
          mode: 'conversation',
          format: {
            sampleRate: 16000,
            channels: 1,
            bitDepth: 16,
            encoding: 'pcm_s16le',
            byteOrder: 'little-endian',
            samplesPerChunk: 320,
          },
        })
      );

      const readyMsg = await waitForJsonMessage<{ type: string; streamId: string; callId: string }>(
        ws,
        'audio.ready'
      );
      assert(typeof readyMsg.callId === 'string' && readyMsg.callId.length > 0, 'audio.ready must include callId');
      const callId = readyMsg.callId;

      // Active record should already exist in MongoDB before audio streams
      const activeDoc = await testStore.getCallById(callId);
      assert(activeDoc !== null && activeDoc.status === 'active', 'Active call record must exist upon audio.ready');

      // Send 5 frames of 16 kHz caller PCM (100 ms = 3200 bytes)
      const callerFrame = makeTonePcm(16000, 320, 1500);
      for (let i = 0; i < 5; i++) {
        ws.send(callerFrame);
      }

      // Simulate Gemini sending multi-part serverContent (inputTranscription + outputTranscription + 2 audio parts + interrupted)
      await sleep(25);
      providerCallbacks!.onMessage!({
        serverContent: {
          inputTranscription: { text: 'Namaste ', finished: false },
        },
      } as any);
      providerCallbacks!.onMessage!({
        serverContent: {
          inputTranscription: { text: 'message lena hai.', finished: true },
        },
      } as any);
      await sleep(15);
      // Multi-part response event containing both audio and transcription + interruption
      providerCallbacks!.onMessage!({
        serverContent: {
          outputTranscription: { text: 'Ji zaroor, bataiye kya message hai?', finished: true },
          interrupted: true,
          modelTurn: {
            parts: [
              { inlineData: { mimeType: 'audio/pcm;rate=24000', data: replyPcm.subarray(0, 2400).toString('base64') } },
              { inlineData: { mimeType: 'audio/pcm;rate=24000', data: replyPcm.subarray(2400).toString('base64') } },
            ],
          },
        },
      } as any);

      // End conversation cleanly & verify audio.stopped + conversation.finalized
      const stoppedPromise = waitForJsonMessage<{ type: string; chunksReceived: number; pcmBytes: number }>(
        ws,
        'audio.stopped'
      );
      const finalizedPromise = waitForJsonMessage<{
        type: string;
        callId: string;
        status: string;
        endReason: string;
        saved: boolean;
        callerAudioState: string;
        assistantAudioState: string;
        transcriptState: string;
        callRecordSaved: boolean;
        transcriptSaved: boolean;
      }>(ws, 'conversation.finalized');

      // Send duplicate audio.stop back-to-back to prove single finalization
      ws.send(JSON.stringify({ type: 'audio.stop', streamId: readyMsg.streamId }));
      ws.send(JSON.stringify({ type: 'audio.stop', streamId: readyMsg.streamId }));

      const stopped = await stoppedPromise;
      const finalized = await finalizedPromise;

      assert(stopped.chunksReceived === 5 && stopped.pcmBytes === 3200, 'Exact PCM count preserved');
      assert(finalized.callId === callId, 'Finalized callId must match');
      assert(finalized.status === 'completed', `Expected completed, got ${finalized.status}`);
      assert(finalized.endReason === 'user_end', `Expected user_end, got ${finalized.endReason}`);
      assert(finalized.saved === true, 'Expected saved=true');
      assert(finalized.callerAudioState === 'ready', 'Expected callerAudioState=ready');
      assert(finalized.assistantAudioState === 'ready', 'Expected assistantAudioState=ready');
      assert(providerClosedCount === 1, 'Provider session closed cleanly once');

      // Await post-call summary completion
      await gateway.awaitPendingBackgroundTasks();

      // Temp call dir must be deleted
      const callTempExists = fs.existsSync(path.join(testTempDir, callId));
      assert(!callTempExists, 'Temp directory owned by finalized call must be cleaned up');

      // Verify Read APIs
      const detailRes = await fetch(`${baseUrl}/api/calls/${callId}`);
      assert(detailRes.status === 200, `Expected 200 from GET /api/calls/:callId, got ${detailRes.status}`);
      const detailJson = (await detailRes.json()) as { success: boolean; data: { call: CallRecord } };
      const savedCall = detailJson.data.call;
      assert(savedCall.status === 'completed', 'Persisted status must be completed');
      assert(savedCall.transcriptState === 'available', `Expected transcriptState=available, got ${savedCall.transcriptState}`);
      assert(savedCall.summaryState === 'complete', `Expected summaryState=complete, got ${savedCall.summaryState}`);
      assert(savedCall.summary?.includes('2 transcript turns'), 'Summary must match generated summary');
      assert(savedCall.callerAudio.byteCount === 3200 && savedCall.callerAudio.durationMs === 100, 'Caller audio metadata mismatch');
      assert(savedCall.assistantAudio.byteCount === 4800 && savedCall.assistantAudio.durationMs === 100, 'Assistant audio metadata mismatch');

      // Transcript API
      const transRes = await fetch(`${baseUrl}/api/calls/${callId}/transcript`);
      assert(transRes.status === 200, 'Expected 200 from transcript API');
      const transJson = (await transRes.json()) as { data: { entries: TranscriptEntry[] } };
      assert(transJson.data.entries.length === 2, `Expected 2 transcript entries, got ${transJson.data.entries.length}`);
      assert(transJson.data.entries[0].speaker === 'caller' && transJson.data.entries[0].text === 'Namaste message lena hai.', 'Caller entry text/order mismatch');
      assert(transJson.data.entries[1].speaker === 'assistant' && transJson.data.entries[1].arrivalOrder === 2, 'Assistant entry order mismatch');
      assert(transJson.data.entries[0].timestampMs <= transJson.data.entries[1].timestampMs, 'Relative timestamps must be monotonic');

      // Audio download APIs + WAV validation
      const callerAudioRes = await fetch(`${baseUrl}/api/calls/${callId}/audio/caller`);
      assert(callerAudioRes.status === 200, 'Expected 200 for caller audio');
      assert(callerAudioRes.headers.get('content-type') === 'audio/wav', 'Caller audio Content-Type must be audio/wav');
      const callerWavBuf = Buffer.from(await callerAudioRes.arrayBuffer());
      assert(Number(callerAudioRes.headers.get('content-length')) === callerWavBuf.length, 'Content-Length must match WAV size');
      const callerWavMeta = parseWavHeader(callerWavBuf);
      assert(callerWavMeta.sampleRate === 16000 && callerWavMeta.dataSize === 3200, 'Caller WAV header mismatch');

      const assistantAudioRes = await fetch(`${baseUrl}/api/calls/${callId}/audio/assistant`);
      assert(assistantAudioRes.status === 200, 'Expected 200 for assistant audio');
      const assistantWavBuf = Buffer.from(await assistantAudioRes.arrayBuffer());
      const assistantWavMeta = parseWavHeader(assistantWavBuf);
      assert(assistantWavMeta.sampleRate === 24000 && assistantWavMeta.dataSize === 4800, 'Assistant WAV header mismatch');

      // Test negative Read API responses (400 / 404)
      const badIdRes = await fetch(`${baseUrl}/api/calls/not-a-uuid`);
      assert(badIdRes.status === 400, 'Invalid callId must return 400');
      const missingRes = await fetch(`${baseUrl}/api/calls/${randomUUID()}`);
      assert(missingRes.status === 404, 'Missing callId must return 404');

      ws.close(1000);
      await gateway.close(200);
      await new Promise<void>((r) => server!.close(() => r()));
      console.log('   Normal end, multi-part transcript, dual GridFS WAVs, summary, and Read APIs verified.');
    }

    // 3. Browser disconnect, provider error, server shutdown, incomplete transcript, summary failure
    console.log('3. Testing browser_disconnect, provider_error, server_shutdown, partial transcript & summary failure...');
    {
      let latestCallbacks: OpenLiveSessionOptions | null = null;
      let summaryShouldFail = false;

      gateway = new SessionGateway({
        allowedOrigin: origin,
        enabled: true,
        callStore: testStore,
        recordingsTempDir: testTempDir,
        summarizeCall: async () => {
          if (summaryShouldFail) throw new Error('Simulated summary outage');
          return { state: 'complete', summary: 'Partial summary.' };
        },
        openConversation: async (opts) => {
          latestCallbacks = opts;
          return {
            sendAudio: () => {},
            close: async () => {},
          };
        },
      });

      const app = express();
      app.use('/api/calls', createCallsRouter({ enabled: true, callStore: testStore }));
      server = http.createServer(app);
      gateway.attachToServer(server);
      await new Promise<void>((r) => server!.listen(0, '127.0.0.1', () => r()));
      const port = (server.address() as AddressInfo).port;
      const baseUrl = `http://127.0.0.1:${port}`;
      const wsUrl = `ws://127.0.0.1:${port}/ws/session`;

      // 3A: browser_disconnect with partial transcript & summary failure
      summaryShouldFail = true;
      const wsDisc = new WebSocket(wsUrl, { headers: { Origin: origin } });
      await waitForJsonMessage(wsDisc, 'session.ready');
      wsDisc.send(JSON.stringify({ type: 'audio.start', mode: 'conversation', format: { sampleRate: 16000, channels: 1, bitDepth: 16, encoding: 'pcm_s16le', samplesPerChunk: 320 } }));
      const readyDisc = await waitForJsonMessage<{ type: string; callId: string }>(wsDisc, 'audio.ready');
      wsDisc.send(makeTonePcm(16000, 320));
      latestCallbacks!.onMessage!({ serverContent: { inputTranscription: { text: 'Hello?', finished: true } } } as any);
      await sleep(20);
      wsDisc.terminate();
      await sleep(80);
      await gateway.awaitPendingBackgroundTasks();

      const discDoc = await testStore.getCallById(readyDisc.callId);
      assert(discDoc?.status === 'interrupted' && discDoc?.endReason === 'browser_disconnect', 'Expected interrupted/browser_disconnect');
      assert(discDoc?.transcriptState === 'partial', `Expected partial transcriptState, got ${discDoc?.transcriptState}`);
      assert(discDoc?.summaryState === 'failed' && discDoc?.summary === null, 'Summary failure must mark failed while retaining call & recording');
      assert(discDoc?.callerAudio.state === 'ready' && discDoc?.assistantAudio.state === 'unavailable', 'Expected caller ready, assistant unavailable');

      // 3B: provider_error with zero transcription
      summaryShouldFail = false;
      const wsProv = new WebSocket(wsUrl, { headers: { Origin: origin } });
      await waitForJsonMessage(wsProv, 'session.ready');
      wsProv.send(JSON.stringify({ type: 'audio.start', mode: 'conversation', format: { sampleRate: 16000, channels: 1, bitDepth: 16, encoding: 'pcm_s16le', samplesPerChunk: 320 } }));
      const readyProv = await waitForJsonMessage<{ type: string; callId: string }>(wsProv, 'audio.ready');
      const provFinPromise = waitForJsonMessage<{ type: string; status: string; endReason: string }>(wsProv, 'conversation.finalized');
      latestCallbacks!.onError!(new Error('Unexpected provider disconnect (code 1011)'));
      const provFin = await provFinPromise;
      assert(provFin.status === 'failed' && provFin.endReason === 'provider_error', 'Provider error must finalize cleanly');
      await sleep(50);
      await gateway.awaitPendingBackgroundTasks();
      const provDoc = await testStore.getCallById(readyProv.callId);
      assert(provDoc?.transcriptState === 'unavailable' && provDoc?.summaryState === 'unavailable', 'Zero transcription must mark transcriptState & summaryState unavailable');

      // 3C: server_shutdown during active call + Pagination test across >= 4 records
      const wsShut = new WebSocket(wsUrl, { headers: { Origin: origin } });
      await waitForJsonMessage(wsShut, 'session.ready');
      wsShut.send(JSON.stringify({ type: 'audio.start', mode: 'conversation', format: { sampleRate: 16000, channels: 1, bitDepth: 16, encoding: 'pcm_s16le', samplesPerChunk: 320 } }));
      const readyShut = await waitForJsonMessage<{ type: string; callId: string }>(wsShut, 'audio.ready');
      wsShut.send(makeTonePcm(16000, 320));
      await sleep(30);

      // Pagination check before closing server
      const page1Res = await fetch(`${baseUrl}/api/calls?limit=2`);
      assert(page1Res.status === 200, 'Page 1 must succeed');
      const page1 = (await page1Res.json()) as { data: { calls: CallRecord[]; nextCursor: string | null } };
      assert(page1.data.calls.length === 2 && page1.data.nextCursor !== null, 'Page 1 must return 2 items and nextCursor');
      const page2Res = await fetch(`${baseUrl}/api/calls?limit=2&cursor=${encodeURIComponent(page1.data.nextCursor!)}`);
      const page2 = (await page2Res.json()) as { data: { calls: CallRecord[]; nextCursor: string | null } };
      assert(page2.data.calls.length === 2 && page2.data.nextCursor === null, 'Page 2 must return remaining 2 items cleanly');
      assert(
        new Date(page1.data.calls[0].startedAt).getTime() >= new Date(page2.data.calls[1].startedAt).getTime(),
        'Calls must be sorted newest first'
      );

      // Shutdown gateway cleanly while wsShut has an active call
      await gateway.close(500);
      await gateway.awaitPendingBackgroundTasks();
      await new Promise<void>((r) => server!.close(() => r()));

      const shutDoc = await testStore.getCallById(readyShut.callId);
      assert(shutDoc?.status === 'interrupted' && shutDoc?.endReason === 'server_shutdown', 'Shutdown must finalize active call as server_shutdown');
      console.log('   Disconnect, provider error, server shutdown, partial/empty transcripts, summary failure & pagination verified.');
    }

    // 4. MongoDB write failure & GridFS recording upload failure
    console.log('4. Testing MongoDB write failure and GridFS upload failure isolation...');
    {
      // 4A: MongoDB write failure does not crash live call and reports saved=false
      const failingDbStore: CallStore = {
        createActiveCall: async () => {
          throw new Error('MongoDB primary unreachable');
        },
        finalizeCallRecord: async () => {
          throw new Error('MongoDB write rejected');
        },
        saveTranscriptEntries: (id, entries) => testStore.saveTranscriptEntries(id, entries),
        updateCallSummary: (id, st, sum) => testStore.updateCallSummary(id, st, sum),
        uploadWavToGridFs: (p, f, m) => testStore.uploadWavToGridFs(p, f, m),
        listCalls: (l, c) => testStore.listCalls(l, c),
        getCallById: (id) => testStore.getCallById(id),
        getCallTranscript: (id) => testStore.getCallTranscript(id),
        openAudioDownload: (fid) => testStore.openAudioDownload(fid),
      };

      const failGateway = new SessionGateway({
        allowedOrigin: origin,
        enabled: true,
        callStore: failingDbStore,
        recordingsTempDir: testTempDir,
        openConversation: async () => ({ sendAudio: () => {}, close: async () => {} }),
      });
      const failServer = http.createServer();
      failGateway.attachToServer(failServer);
      await new Promise<void>((r) => failServer.listen(0, '127.0.0.1', () => r()));
      const portA = (failServer.address() as AddressInfo).port;

      const wsFailDb = new WebSocket(`ws://127.0.0.1:${portA}/ws/session`, { headers: { Origin: origin } });
      await waitForJsonMessage(wsFailDb, 'session.ready');
      wsFailDb.send(JSON.stringify({ type: 'audio.start', mode: 'conversation', format: { sampleRate: 16000, channels: 1, bitDepth: 16, encoding: 'pcm_s16le', samplesPerChunk: 320 } }));
      const readyDbFail = await waitForJsonMessage<{ type: string; streamId: string }>(wsFailDb, 'audio.ready');
      wsFailDb.send(makeTonePcm(16000, 320));
      wsFailDb.send(JSON.stringify({ type: 'audio.stop', streamId: readyDbFail.streamId }));
      const finalizedDbFail = await waitForJsonMessage<{ type: string; saved: boolean; callRecordSaved: boolean; error: string | null }>(wsFailDb, 'conversation.finalized');
      assert(finalizedDbFail.saved === false && finalizedDbFail.callRecordSaved === false, 'DB failure must set saved=false & callRecordSaved=false');
      assert(finalizedDbFail.error !== null && finalizedDbFail.error.includes('MongoDB'), 'DB error must be reported');

      wsFailDb.close(1000);
      await failGateway.close(200);
      await new Promise<void>((r) => failServer.close(() => r()));

      // 4B: Recording upload failure retains call record and marks track failed
      const uploadFailStore: CallStore = {
        createActiveCall: (rec) => testStore.createActiveCall(rec),
        finalizeCallRecord: (rec) => testStore.finalizeCallRecord(rec),
        saveTranscriptEntries: (id, entries) => testStore.saveTranscriptEntries(id, entries),
        updateCallSummary: (id, st, sum) => testStore.updateCallSummary(id, st, sum),
        uploadWavToGridFs: async () => {
          throw new Error('GridFS chunk write failed');
        },
        listCalls: (l, c) => testStore.listCalls(l, c),
        getCallById: (id) => testStore.getCallById(id),
        getCallTranscript: (id) => testStore.getCallTranscript(id),
        openAudioDownload: (fid) => testStore.openAudioDownload(fid),
      };

      const recFailGateway = new SessionGateway({
        allowedOrigin: origin,
        enabled: true,
        callStore: uploadFailStore,
        recordingsTempDir: testTempDir,
        openConversation: async () => ({ sendAudio: () => {}, close: async () => {} }),
      });
      const recFailServer = http.createServer();
      recFailGateway.attachToServer(recFailServer);
      await new Promise<void>((r) => recFailServer.listen(0, '127.0.0.1', () => r()));
      const portB = (recFailServer.address() as AddressInfo).port;

      const wsRecFail = new WebSocket(`ws://127.0.0.1:${portB}/ws/session`, { headers: { Origin: origin } });
      await waitForJsonMessage(wsRecFail, 'session.ready');
      wsRecFail.send(JSON.stringify({ type: 'audio.start', mode: 'conversation', format: { sampleRate: 16000, channels: 1, bitDepth: 16, encoding: 'pcm_s16le', samplesPerChunk: 320 } }));
      const readyRecFail = await waitForJsonMessage<{ type: string; streamId: string; callId: string }>(wsRecFail, 'audio.ready');
      wsRecFail.send(makeTonePcm(16000, 320));
      wsRecFail.send(JSON.stringify({ type: 'audio.stop', streamId: readyRecFail.streamId }));
      const finRecFail = await waitForJsonMessage<{ type: string; saved: boolean; callRecordSaved: boolean; callerAudioState: string }>(wsRecFail, 'conversation.finalized');
      assert(finRecFail.callRecordSaved === true, 'Call record must still save when GridFS upload fails');
      assert(finRecFail.callerAudioState === 'failed' && finRecFail.saved === false, 'Track upload failure must set callerAudioState=failed and saved=false');

      wsRecFail.close(1000);
      await recFailGateway.close(200);
      await new Promise<void>((r) => recFailServer.close(() => r()));
      console.log('   MongoDB write failure & GridFS upload failure isolation verified.');
    }

    // 5. Assistant-initiated end_call tool lifecycle, duplicate safety & final goodbye delivery
    console.log('5. Testing Gemini Live end_call tool flow, goodbye flush, duplicate guard & assistant_end save...');
    {
      let providerCallbacks: OpenLiveSessionOptions | null = null;
      const toolResponsesReceived: Array<{ functionResponses: unknown }> = [];
      let forwardedMicAfterEndCall = 0;
      let endCallActive = false;

      const endGateway = new SessionGateway({
        allowedOrigin: origin,
        enabled: true,
        callStore: testStore,
        recordingsTempDir: testTempDir,
        endCallGoodbyeWaitMs: 80,
        summarizeCall: async ({ entries }) => ({
          state: entries.length > 0 ? 'complete' : 'unavailable',
          summary: 'Caller confirmed ending the call after leaving a callback message.',
        }),
        openConversation: async (opts) => {
          providerCallbacks = opts;
          return {
            sendAudio: () => {
              if (endCallActive) {
                forwardedMicAfterEndCall++;
              }
            },
            sendToolResponse: (params) => {
              toolResponsesReceived.push({ functionResponses: params.functionResponses });
            },
            close: async () => {},
          };
        },
      });
      const endServer = http.createServer();
      endGateway.attachToServer(endServer);
      await new Promise<void>((r) => endServer.listen(0, '127.0.0.1', () => r()));
      const endPort = (endServer.address() as AddressInfo).port;

      const wsEnd = new WebSocket(`ws://127.0.0.1:${endPort}/ws/session`, { headers: { Origin: origin } });
      await waitForJsonMessage(wsEnd, 'session.ready');

      wsEnd.send(JSON.stringify({
        type: 'audio.start',
        mode: 'conversation',
        format: { sampleRate: 16000, channels: 1, bitDepth: 16, encoding: 'pcm_s16le', samplesPerChunk: 320 },
      }));
      const readyEnd = await waitForJsonMessage<{ type: string; streamId: string; callId: string }>(wsEnd, 'audio.ready');
      wsEnd.send(makeTonePcm(16000, 320));
      await sleep(20);

      let binaryGoodbyeFrames = 0;
      const eventsSeen: string[] = [];
      wsEnd.on('message', (data, isBinary) => {
        if (isBinary) {
          binaryGoodbyeFrames++;
          eventsSeen.push('binary');
          return;
        }
        try {
          const parsed = JSON.parse(data.toString()) as { type?: string };
          if (parsed.type) eventsSeen.push(parsed.type);
        } catch {}
      });

      const goodbyePcm = makeTonePcm(24000, 1200, 4000);
      endCallActive = true;
      // Trigger end_call + a duplicate end_call in the same message
      providerCallbacks!.onMessage!({
        toolCall: {
          functionCalls: [
            { id: 'call-end-1', name: 'end_call', args: { reason: 'caller_confirmed_end' } },
            { id: 'call-end-dup', name: 'end_call', args: { reason: 'caller_confirmed_end' } },
          ],
        },
      } as never);

      // Extra caller mic audio sent during goodbye must NOT forward to Gemini Live (prevents 1008 Policy Violation)
      wsEnd.send(makeTonePcm(16000, 320));
      await sleep(10);
      assert(forwardedMicAfterEndCall === 0, 'Backend must gate upstream audio forwarding after end_call');

      // Model speaks goodbye audio and finishes turn
      providerCallbacks!.onMessage!({
        serverContent: {
          outputTranscription: { text: 'Theek hai, dhanyavaad, namaste!', finished: true },
          modelTurn: {
            parts: [{ inlineData: { data: goodbyePcm.toString('base64'), mimeType: 'audio/pcm;rate=24000' } }],
          },
          turnComplete: true,
        },
      } as never);

      const endRequested = await waitForJsonMessage<{ type: string; callId: string; reason: string }>(
        wsEnd,
        'conversation.end_requested',
        2000
      );
      assert(endRequested.callId === readyEnd.callId, 'conversation.end_requested callId mismatch');
      assert(eventsSeen.includes('conversation.ending'), 'conversation.ending notification must arrive first');
      assert(binaryGoodbyeFrames > 0, 'Final goodbye audio frame must reach browser before end_requested');
      assert(
        eventsSeen.indexOf('binary') < eventsSeen.indexOf('conversation.end_requested'),
        'Goodbye audio must arrive before conversation.end_requested'
      );

      assert(toolResponsesReceived.length === 1, 'Expected 1 batch of tool responses');
      const responsesList = toolResponsesReceived[0].functionResponses as Array<{ id?: string; response?: { accepted?: boolean } }>;
      assert(responsesList.length === 2, 'Expected both primary and duplicate responses');
      assert(responsesList[0].id === 'call-end-1' && responsesList[0].response?.accepted === true, 'Primary end_call must be accepted');
      assert(responsesList[1].id === 'call-end-dup' && responsesList[1].response?.accepted === false, 'Duplicate end_call must be rejected safely');

      wsEnd.send(JSON.stringify({ type: 'audio.stop', streamId: readyEnd.streamId }));
      const finalizedEnd = await waitForJsonMessage<{
        type: string;
        status: string;
        endReason: string;
        saved: boolean;
      }>(wsEnd, 'conversation.finalized');
      assert(finalizedEnd.status === 'completed', `Expected completed status, got ${finalizedEnd.status}`);
      assert(finalizedEnd.endReason === 'assistant_end', `Expected assistant_end reason, got ${finalizedEnd.endReason}`);
      assert(finalizedEnd.saved === true, 'Assistant-ended call must save cleanly');

      await endGateway.awaitPendingBackgroundTasks();
      const persisted = await testStore.getCallById(readyEnd.callId);
      assert(persisted !== null && persisted.status === 'completed' && persisted.endReason === 'assistant_end', 'MongoDB must record completed/assistant_end');
      const persistedTranscript = await testStore.getCallTranscript(readyEnd.callId);
      assert(
        persistedTranscript.some((e) => e.speaker === 'assistant' && e.text.includes('namaste')),
        'Goodbye transcript must persist in MongoDB'
      );

      wsEnd.close(1000);
      await endGateway.close(200);
      await new Promise<void>((r) => endServer.close(() => r()));
      console.log('   Assistant end_call flow, duplicate handling, goodbye audio delivery & assistant_end persistence verified.');
    }

    // 6. V4 Settings API, Dynamic Persona & Owner Context + Call Deletion API
    console.log('6. Testing V4 owner/persona settings API, SessionGateway injection & DELETE /api/calls/:callId...');
    {
      const settingsRepo = new MongoSettingsRepository(async () => ({
        client,
        db,
        calls,
        transcriptEntries,
        audioBucket,
      }));
      const initialSettings = await settingsRepo.getSettings();
      assert(
        initialSettings.activePersonaId === 'callsathi-hinglish-female-v1' &&
          initialSettings.ownerName === '',
        'Default settings must match Everyday Hinglish and empty owner fields'
      );

      let observedPersonaId = '';
      let observedOwnerName = '';
      let observedLanguageMode = '';
      let v4Callbacks: OpenLiveSessionOptions | null = null;
      const v4Gateway = new SessionGateway({
        allowedOrigin: origin,
        enabled: true,
        callStore: testStore,
        loadSettings: () => settingsRepo.getSettings(),
        recordingsTempDir: testTempDir,
        summarizeCall: async () => ({ state: 'complete', summary: 'Delete test summary.' }),
        openConversation: async (opts) => {
          v4Callbacks = opts;
          observedPersonaId = opts.persona?.id || '';
          observedOwnerName = opts.ownerSettings?.ownerName || '';
          observedLanguageMode = opts.ownerSettings?.languageMode || '';
          return {
            model: 'gemini-3.8-live-test',
            persona: opts.persona || { id: 'callsathi-hinglish-female-v1', displayName: 'Everyday Hinglish' },
            sendAudio: () => {},
            close: async () => {},
          };
        },
      });

      const v4App = express();
      v4App.use(express.json());
      v4App.use('/api/calls', createCallsRouter({ enabled: true, callStore: testStore }));
      v4App.use('/api/settings', createSettingsRouter({ enabled: true, settingsStore: settingsRepo }));
      v4App.use(notFoundHandler);
      v4App.use(errorHandler);

      const v4Server = http.createServer(v4App);
      v4Gateway.attachToServer(v4Server);
      await new Promise<void>((r) => v4Server.listen(0, '127.0.0.1', () => r()));
      const v4Port = (v4Server.address() as AddressInfo).port;
      const v4Base = `http://127.0.0.1:${v4Port}`;

      const badPutRes = await fetch(`${v4Base}/api/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ownerName: 'Rahul', activePersonaId: 'non-existent-persona' }),
      });
      assert(badPutRes.status === 400, `Expected 400 for invalid persona, got ${badPutRes.status}`);

      const badLangRes = await fetch(`${v4Base}/api/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ownerName: 'Rahul',
          activePersonaId: 'callsathi-hindi-classic-v1',
          languageMode: 'invalid_mode',
        }),
      });
      assert(badLangRes.status === 400, `Expected 400 for invalid languageMode, got ${badLangRes.status}`);

      const goodPutRes = await fetch(`${v4Base}/api/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ownerName: 'Rahul',
          ownerAvailability: 'Busy until 6 PM',
          callbackNote: 'Leave phone number.',
          activePersonaId: 'callsathi-hindi-classic-v1',
          languageMode: 'strict_hindi_hinglish',
        }),
      });
      assert(goodPutRes.status === 200, `Expected 200 saving settings, got ${goodPutRes.status}`);

      const wsV4 = new WebSocket(`ws://127.0.0.1:${v4Port}/ws/session`, { headers: { Origin: origin } });
      await waitForJsonMessage(wsV4, 'session.ready');
      wsV4.send(
        JSON.stringify({
          type: 'audio.start',
          mode: 'conversation',
          format: {
            sampleRate: 16000,
            channels: 1,
            bitDepth: 16,
            encoding: 'pcm_s16le',
            byteOrder: 'little-endian',
            samplesPerChunk: 320,
          },
        })
      );
      const v4Ready = await waitForJsonMessage<{ type: string; streamId: string; callId: string }>(
        wsV4,
        'audio.ready'
      );
      assert(observedPersonaId === 'callsathi-hindi-classic-v1', `Expected Hindi Classic injected, got ${observedPersonaId}`);
      assert(observedOwnerName === 'Rahul', `Expected ownerName Rahul injected, got ${observedOwnerName}`);
      assert(observedLanguageMode === 'strict_hindi_hinglish', `Expected strict_hindi_hinglish injected, got ${observedLanguageMode}`);
      assert(Boolean(v4Callbacks), 'Expected openConversation options captured');

      wsV4.send(makeTonePcm(16000, 320, 1200));
      wsV4.send(JSON.stringify({ type: 'audio.stop', streamId: v4Ready.streamId }));
      await waitForJsonMessage(wsV4, 'conversation.finalized');
      await v4Gateway.awaitPendingBackgroundTasks();

      const savedV4Call = await testStore.getCallById(v4Ready.callId);
      assert(savedV4Call?.personaId === 'callsathi-hindi-classic-v1', 'Saved call must record selected personaId');

      const delRes = await fetch(`${v4Base}/api/calls/${v4Ready.callId}`, { method: 'DELETE' });
      assert(delRes.status === 200, `Expected 200 on DELETE call, got ${delRes.status}`);
      const afterDelGet = await fetch(`${v4Base}/api/calls/${v4Ready.callId}`);
      assert(afterDelGet.status === 404, `Deleted call must return 404 on subsequent GET, got ${afterDelGet.status}`);
      const afterDelAudio = await fetch(`${v4Base}/api/calls/${v4Ready.callId}/audio/caller`);
      assert(afterDelAudio.status === 404, 'Deleted call audio must also return 404');

      wsV4.close(1000);
      await v4Gateway.close(200);
      await new Promise<void>((r) => v4Server.close(() => r()));
      console.log('   Settings persistence, SessionGateway persona/owner injection & DELETE /api/calls/:callId verified.');
    }

    console.log('\nAll CallSathi V3 + V4 Settings/Delete + Assistant End-Call tests passed successfully!');
  } finally {
    try {
      await db.dropDatabase();
    } catch {}
    await client.close();
    try {
      await fs.promises.rm(testTempDir, { recursive: true, force: true });
    } catch {}
  }
}

runSavedConversationsTests().catch((err) => {
  console.error('\nSaved conversations test suite failed:');
  console.error(err);
  process.exit(1);
});
