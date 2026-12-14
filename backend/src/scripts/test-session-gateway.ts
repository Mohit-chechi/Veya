/**
 * CallSathi Backend WebSocket Gateway Verification Suite.
 *
 * Verifies:
 * 1. Valid connection receives session.ready with protocolVersion 1 and valid UUID sessionId.
 * 2. Application ping/pong round-trip matches requestId.
 * 3. Missing Origin header is rejected with HTTP 403 Forbidden.
 * 4. Disallowed Origin header (e.g. http://untrusted.origin) is rejected with HTTP 403 Forbidden.
 * 5. Invalid path (e.g. /ws/invalid) is rejected with HTTP 404 Not Found.
 * 6. Endpoint disabled in non-development mode (e.g. enabled: false) is rejected with HTTP 404.
 * 7. Malformed JSON is rejected with close code 1002 (Protocol Error).
 * 8. Invalid message shapes (missing type, non-object, invalid requestId) rejected with close code 1008.
 * 9. Binary messages rejected without active stream with close code 1003.
 * 10. Oversized payloads (> 8 KiB) rejected with close code 1009.
 * 11. Control-message rate limit closes connection when exceeding threshold (e.g. > 10 msgs in window).
 * 12. Valid audio stream lifecycle (audio.start -> audio.ready -> full 640B frames -> audio.stop -> exact summary) & same-socket restart.
 * 13. Terminal partial chunk handling (even 2–638 B) & exact non-rounded sample frames and duration calculation.
 * 14. Binary frame after terminal partial chunk rejected with close code 1008.
 * 15. Unsupported audio format in audio.start (sample rate, channels, bit depth, encoding, chunk size) rejected with close code 1008.
 * 16. Malformed audio frames (empty 0B, odd length, oversized >640B) rejected with close code 1008.
 * 17. Duplicate audio.start while stream active rejected with close code 1008.
 * 18. audio.stop validation: stop without active stream or with wrong streamId rejected with close code 1008.
 * 19. Binary frame received after audio.stop rejected with close code 1003.
 * 20. Interleaved control ping/pong during active audio streaming without disruption to counters.
 * 21. Separation of control and audio rate limits (50 fps audio does not starve control; audio flooding triggers audio limit).
 * 22. Disconnect cleanup with active audio stream.
 * 23. Bounded graceful shutdown with active streaming clients closes with code 1001.
 */

import http, { Server } from 'node:http';
import { AddressInfo } from 'node:net';
import WebSocket from 'ws';
import {
  SessionGateway,
  SessionReadyMessage,
  SessionPongMessage,
  AudioReadyMessage,
  AudioStoppedMessage,
} from '../services/session/session-gateway';

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function waitForMessage<T>(ws: WebSocket, type: string, timeoutMs = 2000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Timed out waiting for message type "${type}" (${timeoutMs}ms)`)),
      timeoutMs
    );
    const handler = (data: WebSocket.RawData) => {
      try {
        const parsed = JSON.parse(data.toString());
        if (parsed.type === type) {
          clearTimeout(timer);
          ws.removeListener('message', handler);
          resolve(parsed as T);
        }
      } catch {}
    };
    ws.on('message', handler);
    ws.once('close', (code, reason) => {
      clearTimeout(timer);
      ws.removeListener('message', handler);
      reject(new Error(`Socket closed (code ${code}: ${reason.toString()}) while waiting for "${type}"`));
    });
    ws.once('error', (err) => {
      clearTimeout(timer);
      ws.removeListener('message', handler);
      reject(err);
    });
  });
}

function waitForClose(ws: WebSocket, timeoutMs = 2000): Promise<{ code: number; reason: string }> {
  return new Promise<{ code: number; reason: string }>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Timed out waiting for socket close (${timeoutMs}ms)`)),
      timeoutMs
    );
    ws.once('close', (code, reason) => {
      clearTimeout(timer);
      resolve({ code, reason: reason.toString() });
    });
    ws.once('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

async function connectAndAwaitReady(wsUrl: string, allowedOrigin: string): Promise<WebSocket> {
  const ws = new WebSocket(wsUrl, { headers: { Origin: allowedOrigin } });
  await waitForMessage<SessionReadyMessage>(ws, 'session.ready');
  return ws;
}

function createEphemeralServer(): Promise<{ server: Server; port: number }> {
  const server = http.createServer((_req, res) => {
    res.writeHead(404);
    res.end();
  });

  return new Promise((resolve, reject) => {
    server.listen(0, '127.0.0.1', () => {
      const port = (server.address() as AddressInfo).port;
      resolve({ server, port });
    });
    server.on('error', reject);
  });
}

async function runSessionGatewayTests(): Promise<void> {
  console.log('=== CallSathi WebSocket Session Gateway Test Suite ===\n');

  const allowedOrigin = 'http://localhost:5173';
  const { server, port } = await createEphemeralServer();
  const gateway = new SessionGateway({
    allowedOrigin,
    enabled: true,
    maxPayloadBytes: 8192,
    rateLimitMaxMessages: 10,
    rateLimitWindowMs: 2000,
    heartbeatIntervalMs: 5000,
  });

  gateway.attachToServer(server);
  const wsUrl = `ws://127.0.0.1:${port}/ws/session`;

  try {
    // 1. Valid Connection and session.ready receipt
    console.log('1. Testing valid connection and session.ready acknowledgement...');
    const ws1 = new WebSocket(wsUrl, {
      headers: { Origin: allowedOrigin },
    });

    const readyMsg = await new Promise<SessionReadyMessage>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for session.ready')), 2000);
      ws1.on('message', (data) => {
        try {
          const parsed = JSON.parse(data.toString());
          if (parsed.type === 'session.ready') {
            clearTimeout(timer);
            resolve(parsed);
          }
        } catch (e) {
          clearTimeout(timer);
          reject(e);
        }
      });
      ws1.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });

    assert(readyMsg.protocolVersion === 1, `Expected protocolVersion 1, got ${readyMsg.protocolVersion}`);
    assert(typeof readyMsg.sessionId === 'string', 'Expected sessionId to be a string');
    assert(readyMsg.sessionId.length >= 32, `Expected UUID sessionId, got "${readyMsg.sessionId}"`);
    console.log(`   Connected successfully! Session ID: ${readyMsg.sessionId}`);

    // 2. Application Ping / Pong Matching
    console.log('2. Testing application ping and pong matching...');
    const testRequestId = 'req-test-12345';
    ws1.send(JSON.stringify({ type: 'session.ping', requestId: testRequestId }));

    const pongMsg = await new Promise<SessionPongMessage>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for session.pong')), 2000);
      ws1.on('message', (data) => {
        try {
          const parsed = JSON.parse(data.toString());
          if (parsed.type === 'session.pong') {
            clearTimeout(timer);
            resolve(parsed);
          }
        } catch (e) {
          clearTimeout(timer);
          reject(e);
        }
      });
      ws1.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });

    assert(pongMsg.requestId === testRequestId, `Expected requestId "${testRequestId}", got "${pongMsg.requestId}"`);
    console.log(`   Ping matched pong response with requestId: ${pongMsg.requestId}`);

    ws1.close(1000);
    await sleep(50);

    // 3. Missing Origin Rejection (HTTP 403)
    console.log('3. Testing missing Origin header rejection (HTTP 403)...');
    const wsMissingOrigin = new WebSocket(wsUrl); // No Origin header passed
    const missingOriginError = await new Promise<string>((resolve) => {
      wsMissingOrigin.on('error', (err) => resolve(err.message));
    });
    assert(
      missingOriginError.includes('403') || missingOriginError.includes('Unexpected server response: 403'),
      `Expected 403 error, got "${missingOriginError}"`
    );
    console.log('   Missing Origin was rejected with HTTP 403.');

    // 4. Disallowed Origin Rejection (HTTP 403)
    console.log('4. Testing mismatched/untrusted Origin rejection (HTTP 403)...');
    const wsUntrustedOrigin = new WebSocket(wsUrl, {
      headers: { Origin: 'http://malicious-site.example' },
    });
    const untrustedOriginError = await new Promise<string>((resolve) => {
      wsUntrustedOrigin.on('error', (err) => resolve(err.message));
    });
    assert(
      untrustedOriginError.includes('403') || untrustedOriginError.includes('Unexpected server response: 403'),
      `Expected 403 error, got "${untrustedOriginError}"`
    );
    console.log('   Mismatched Origin was rejected with HTTP 403.');

    // 5. Invalid Path Rejection (HTTP 404)
    console.log('5. Testing invalid path rejection (HTTP 404)...');
    const wsInvalidPath = new WebSocket(`ws://127.0.0.1:${port}/ws/unknown-path`, {
      headers: { Origin: allowedOrigin },
    });
    const invalidPathError = await new Promise<string>((resolve) => {
      wsInvalidPath.on('error', (err) => resolve(err.message));
    });
    assert(
      invalidPathError.includes('404') || invalidPathError.includes('Unexpected server response: 404'),
      `Expected 404 error, got "${invalidPathError}"`
    );
    console.log('   Invalid upgrade path was rejected with HTTP 404.');

    // 6. Endpoint Disabled in Production / Non-Development Mode
    console.log('6. Testing endpoint disabled in non-development mode...');
    const { server: prodServer, port: prodPort } = await createEphemeralServer();
    const prodGateway = new SessionGateway({
      allowedOrigin,
      enabled: false, // Disabled
    });
    prodGateway.attachToServer(prodServer);

    const wsProd = new WebSocket(`ws://127.0.0.1:${prodPort}/ws/session`, {
      headers: { Origin: allowedOrigin },
    });
    const prodError = await new Promise<string>((resolve) => {
      wsProd.on('error', (err) => resolve(err.message));
    });
    assert(
      prodError.includes('404') || prodError.includes('Unexpected server response: 404'),
      `Expected 404 when disabled, got "${prodError}"`
    );
    console.log('   Disabled endpoint rejected upgrade with HTTP 404.');
    await prodGateway.close(200);
    await new Promise<void>((r) => prodServer.close(() => r()));

    // 7. Malformed JSON Rejection (Close code 1002)
    console.log('7. Testing malformed JSON closes socket (code 1002)...');
    const wsMalformed = new WebSocket(wsUrl, { headers: { Origin: allowedOrigin } });
    await new Promise<void>((r) => wsMalformed.once('open', () => r()));
    wsMalformed.send('{ bad json: not valid');

    const malformedClose = await new Promise<{ code: number; reason: string }>((resolve) => {
      wsMalformed.on('close', (code, reason) => resolve({ code, reason: reason.toString() }));
    });
    assert(malformedClose.code === 1002, `Expected close code 1002 for malformed JSON, got ${malformedClose.code}`);
    console.log(`   Malformed JSON resulted in close code ${malformedClose.code} (${malformedClose.reason}).`);

    // 8. Invalid Message Shapes and Unsupported Types (Close code 1008)
    console.log('8. Testing unsupported message type closes socket (code 1008)...');
    const wsUnsupported = new WebSocket(wsUrl, { headers: { Origin: allowedOrigin } });
    await new Promise<void>((r) => wsUnsupported.once('open', () => r()));
    wsUnsupported.send(JSON.stringify({ type: 'ai.start_call', payload: 'hack' }));

    const unsupportedClose = await new Promise<{ code: number; reason: string }>((resolve) => {
      wsUnsupported.on('close', (code, reason) => resolve({ code, reason: reason.toString() }));
    });
    assert(unsupportedClose.code === 1008, `Expected close code 1008, got ${unsupportedClose.code}`);
    console.log(`   Unsupported message type resulted in close code ${unsupportedClose.code} (${unsupportedClose.reason}).`);

    console.log('   Testing invalid requestId length closes socket (code 1008)...');
    const wsInvalidReqId = new WebSocket(wsUrl, { headers: { Origin: allowedOrigin } });
    await new Promise<void>((r) => wsInvalidReqId.once('open', () => r()));
    wsInvalidReqId.send(JSON.stringify({ type: 'session.ping', requestId: 'a'.repeat(65) })); // 65 chars (> 64 max)

    const invalidReqIdClose = await new Promise<{ code: number; reason: string }>((resolve) => {
      wsInvalidReqId.on('close', (code, reason) => resolve({ code, reason: reason.toString() }));
    });
    assert(invalidReqIdClose.code === 1008, `Expected close code 1008, got ${invalidReqIdClose.code}`);
    console.log(`   Invalid requestId length resulted in close code ${invalidReqIdClose.code}.`);

    // 9. Binary Messages Rejection (Close code 1003)
    console.log('9. Testing binary message rejection (code 1003)...');
    const wsBinary = new WebSocket(wsUrl, { headers: { Origin: allowedOrigin } });
    await new Promise<void>((r) => wsBinary.once('open', () => r()));
    wsBinary.send(Buffer.from([0x00, 0x01, 0x02, 0x03])); // Binary frame

    const binaryClose = await new Promise<{ code: number; reason: string }>((resolve) => {
      wsBinary.on('close', (code, reason) => resolve({ code, reason: reason.toString() }));
    });
    assert(binaryClose.code === 1003, `Expected close code 1003 for binary payload, got ${binaryClose.code}`);
    console.log(`   Binary payload resulted in close code ${binaryClose.code} (${binaryClose.reason}).`);

    // 10. Oversized Payloads Rejection (Close code 1009)
    console.log('10. Testing oversized payload rejection (> 8 KiB, code 1009)...');
    const wsOversized = new WebSocket(wsUrl, { headers: { Origin: allowedOrigin } });
    await new Promise<void>((r) => wsOversized.once('open', () => r()));
    const hugePayload = JSON.stringify({ type: 'session.ping', requestId: 'x'.repeat(60), data: 'y'.repeat(9000) });
    wsOversized.send(hugePayload);

    const oversizedClose = await new Promise<{ code: number; reason: string }>((resolve) => {
      wsOversized.on('close', (code, reason) => resolve({ code, reason: reason.toString() }));
    });
    assert(
      oversizedClose.code === 1009,
      `Expected close code 1009 for oversized payload, got ${oversizedClose.code}`
    );
    console.log(`   Oversized payload resulted in close code ${oversizedClose.code}.`);

    // 11. Message-Rate Limiting (Close code 1008)
    console.log('11. Testing message-rate limit closes connection (code 1008)...');
    const wsRateLimited = new WebSocket(wsUrl, { headers: { Origin: allowedOrigin } });
    await new Promise<void>((r) => wsRateLimited.once('open', () => r()));

    // Send 15 messages quickly when limit is 10 messages
    for (let i = 0; i < 15; i++) {
      wsRateLimited.send(JSON.stringify({ type: 'session.ping', requestId: `req-${i}` }));
    }

    const rateLimitClose = await new Promise<{ code: number; reason: string }>((resolve) => {
      wsRateLimited.on('close', (code, reason) => resolve({ code, reason: reason.toString() }));
    });
    assert(rateLimitClose.code === 1008, `Expected close code 1008 for rate limit, got ${rateLimitClose.code}`);
    assert(rateLimitClose.reason.includes('Rate limit exceeded'), `Unexpected reason: ${rateLimitClose.reason}`);
    console.log(`   Rate limit exceeded resulted in close code ${rateLimitClose.code} (${rateLimitClose.reason}).`);

    // 12. Valid Audio Stream Lifecycle & Restart on Same Socket
    console.log('12. Testing valid audio stream lifecycle and restart on same socket...');
    {
      const wsAudio = await connectAndAwaitReady(wsUrl, allowedOrigin);

      // Start stream
      wsAudio.send(
        JSON.stringify({
          type: 'audio.start',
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

      const ready1 = await waitForMessage<AudioReadyMessage>(wsAudio, 'audio.ready');
      assert(typeof ready1.streamId === 'string' && ready1.streamId.length >= 32, 'Expected valid UUID streamId');
      assert(ready1.format.sampleRate === 16000, 'Expected 16000 Hz');
      assert(ready1.format.channels === 1, 'Expected mono (1 channel)');
      assert(ready1.format.bitDepth === 16, 'Expected 16-bit');
      assert(ready1.format.encoding === 'pcm_s16le', 'Expected pcm_s16le');
      assert(ready1.format.samplesPerChunk === 320, 'Expected 320 samples per chunk');

      // Send 5 full 640-byte frames (5 * 640 B = 3200 B, 5 * 320 = 1600 samples = 100 ms)
      for (let i = 0; i < 5; i++) {
        wsAudio.send(Buffer.alloc(640));
      }

      // Stop stream
      wsAudio.send(JSON.stringify({ type: 'audio.stop', streamId: ready1.streamId }));
      const stopped1 = await waitForMessage<AudioStoppedMessage>(wsAudio, 'audio.stopped');
      assert(stopped1.streamId === ready1.streamId, `Expected streamId ${ready1.streamId}, got ${stopped1.streamId}`);
      assert(stopped1.chunksReceived === 5, `Expected 5 chunks received, got ${stopped1.chunksReceived}`);
      assert(stopped1.sampleFrames === 1600, `Expected 1600 sample frames, got ${stopped1.sampleFrames}`);
      assert(stopped1.pcmBytes === 3200, `Expected 3200 bytes, got ${stopped1.pcmBytes}`);
      assert(stopped1.durationMs === 100, `Expected duration 100 ms, got ${stopped1.durationMs}`);

      // Restart fresh audio stream on the SAME socket
      wsAudio.send(
        JSON.stringify({
          type: 'audio.start',
          sampleRate: 16000,
          channels: 1,
          bitDepth: 16,
          encoding: 'pcm_s16le',
          samplesPerChunk: 320,
        })
      );

      const ready2 = await waitForMessage<AudioReadyMessage>(wsAudio, 'audio.ready');
      assert(ready2.streamId !== ready1.streamId, 'New stream must have fresh unique streamId');

      // Send 2 full frames (2 * 640 B = 1280 B, 640 samples = 40 ms)
      wsAudio.send(Buffer.alloc(640));
      wsAudio.send(Buffer.alloc(640));

      wsAudio.send(JSON.stringify({ type: 'audio.stop', streamId: ready2.streamId }));
      const stopped2 = await waitForMessage<AudioStoppedMessage>(wsAudio, 'audio.stopped');
      assert(stopped2.streamId === ready2.streamId, 'StreamId must match second stream');
      assert(stopped2.chunksReceived === 2, `Expected 2 chunks, got ${stopped2.chunksReceived}`);
      assert(stopped2.sampleFrames === 640, `Expected 640 samples, got ${stopped2.sampleFrames}`);
      assert(stopped2.pcmBytes === 1280, `Expected 1280 bytes, got ${stopped2.pcmBytes}`);
      assert(stopped2.durationMs === 40, `Expected duration 40 ms, got ${stopped2.durationMs}`);

      wsAudio.close(1000);
      await sleep(30);
      console.log('   Audio stream lifecycle and same-socket restart verified.');
    }

    // 13. Terminal Partial Chunk Handling & Non-Rounded Exact Duration
    console.log('13. Testing terminal partial chunk handling (even 2-638 bytes) & exact duration...');
    {
      const wsPartial = await connectAndAwaitReady(wsUrl, allowedOrigin);

      wsPartial.send(
        JSON.stringify({
          type: 'audio.start',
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
      const ready = await waitForMessage<AudioReadyMessage>(wsPartial, 'audio.ready');

      // Send 2 full frames (640 bytes each = 1280 bytes, 640 samples = 40 ms)
      wsPartial.send(Buffer.alloc(640));
      wsPartial.send(Buffer.alloc(640));

      // Send 1 terminal partial chunk of 86 bytes (43 samples, simulating V2C4B 48k tail)
      wsPartial.send(Buffer.alloc(86));

      // Stop stream
      wsPartial.send(JSON.stringify({ type: 'audio.stop', streamId: ready.streamId }));
      const stopped = await waitForMessage<AudioStoppedMessage>(wsPartial, 'audio.stopped');

      assert(stopped.chunksReceived === 3, `Expected 3 chunks, got ${stopped.chunksReceived}`);
      assert(stopped.sampleFrames === 683, `Expected 683 sample frames (640 + 43), got ${stopped.sampleFrames}`);
      assert(stopped.pcmBytes === 1366, `Expected 1366 bytes (1280 + 86), got ${stopped.pcmBytes}`);
      assert(stopped.durationMs === 42.6875, `Expected exact duration 42.6875 ms, got ${stopped.durationMs}`);
      assert(stopped.durationMs !== 60, 'Tail must NOT be rounded up to 60 ms (3 * 20ms)');

      wsPartial.close(1000);
      await sleep(30);
      console.log('   Terminal partial chunk and exact sample frame count verified.');
    }

    // 14. Binary Frame After Terminal Partial Rejection (Close code 1008)
    console.log('14. Testing frame after terminal partial chunk rejection (code 1008)...');
    {
      const wsPostPartial = await connectAndAwaitReady(wsUrl, allowedOrigin);

      wsPostPartial.send(
        JSON.stringify({
          type: 'audio.start',
          format: {
            sampleRate: 16000,
            channels: 1,
            bitDepth: 16,
            encoding: 'pcm_s16le',
            samplesPerChunk: 320,
          },
        })
      );
      await waitForMessage<AudioReadyMessage>(wsPostPartial, 'audio.ready');

      // Send terminal partial chunk
      wsPostPartial.send(Buffer.alloc(86));

      // Send another audio frame after terminal partial
      wsPostPartial.send(Buffer.alloc(640));

      const closeRes = await waitForClose(wsPostPartial);
      assert(closeRes.code === 1008, `Expected close code 1008, got ${closeRes.code}`);
      assert(
        closeRes.reason.includes('after terminal partial chunk'),
        `Unexpected reason: ${closeRes.reason}`
      );
      console.log(`   Audio frame after terminal partial rejected with code ${closeRes.code}.`);
    }

    // 15. Wrong Format Rejections in audio.start (Close code 1008)
    console.log('15. Testing wrong format rejections in audio.start (code 1008)...');
    {
      const testCases = [
        { label: 'sampleRate 48000', format: { sampleRate: 48000, channels: 1, bitDepth: 16, encoding: 'pcm_s16le', samplesPerChunk: 320 } },
        { label: 'channels 2 (stereo)', format: { sampleRate: 16000, channels: 2, bitDepth: 16, encoding: 'pcm_s16le', samplesPerChunk: 320 } },
        { label: 'bitDepth 24', format: { sampleRate: 16000, channels: 1, bitDepth: 24, encoding: 'pcm_s16le', samplesPerChunk: 320 } },
        { label: 'encoding opus', format: { sampleRate: 16000, channels: 1, bitDepth: 16, encoding: 'opus', samplesPerChunk: 320 } },
        { label: 'samplesPerChunk 160', format: { sampleRate: 16000, channels: 1, bitDepth: 16, encoding: 'pcm_s16le', samplesPerChunk: 160 } },
        { label: 'missing format fields', format: {} },
      ];

      for (const tc of testCases) {
        const wsFmt = await connectAndAwaitReady(wsUrl, allowedOrigin);
        wsFmt.send(JSON.stringify({ type: 'audio.start', format: tc.format }));
        const closeRes = await waitForClose(wsFmt);
        assert(closeRes.code === 1008, `Expected code 1008 for ${tc.label}, got ${closeRes.code}`);
        assert(
          closeRes.reason.includes('Unsupported audio format'),
          `Unexpected reason for ${tc.label}: ${closeRes.reason}`
        );
      }
      console.log('   All unsupported audio.start formats rejected with close code 1008.');
    }

    // 16. Malformed Audio Frames (Empty, Odd Length, Oversized)
    console.log('16. Testing malformed audio frame rejections (code 1008)...');
    {
      // 16A: Empty frame (0 bytes)
      {
        const wsEmpty = await connectAndAwaitReady(wsUrl, allowedOrigin);
        wsEmpty.send(JSON.stringify({ type: 'audio.start', sampleRate: 16000, channels: 1, bitDepth: 16, encoding: 'pcm_s16le', samplesPerChunk: 320 }));
        await waitForMessage<AudioReadyMessage>(wsEmpty, 'audio.ready');
        wsEmpty.send(Buffer.alloc(0));
        const closeRes = await waitForClose(wsEmpty);
        assert(closeRes.code === 1008, `Expected code 1008 for empty frame, got ${closeRes.code}`);
        assert(closeRes.reason.includes('Empty audio frame'), `Unexpected reason: ${closeRes.reason}`);
      }

      // 16B: Odd byte length (e.g. 639 bytes)
      {
        const wsOdd = await connectAndAwaitReady(wsUrl, allowedOrigin);
        wsOdd.send(JSON.stringify({ type: 'audio.start', sampleRate: 16000, channels: 1, bitDepth: 16, encoding: 'pcm_s16le', samplesPerChunk: 320 }));
        await waitForMessage<AudioReadyMessage>(wsOdd, 'audio.ready');
        wsOdd.send(Buffer.alloc(639));
        const closeRes = await waitForClose(wsOdd);
        assert(closeRes.code === 1008, `Expected code 1008 for odd-byte frame, got ${closeRes.code}`);
        assert(closeRes.reason.includes('odd byte length'), `Unexpected reason: ${closeRes.reason}`);
      }

      // 16C: Oversized frame (> 640 bytes, e.g. 642 bytes)
      {
        const wsOversized = await connectAndAwaitReady(wsUrl, allowedOrigin);
        wsOversized.send(JSON.stringify({ type: 'audio.start', sampleRate: 16000, channels: 1, bitDepth: 16, encoding: 'pcm_s16le', samplesPerChunk: 320 }));
        await waitForMessage<AudioReadyMessage>(wsOversized, 'audio.ready');
        wsOversized.send(Buffer.alloc(642));
        const closeRes = await waitForClose(wsOversized);
        assert(closeRes.code === 1008, `Expected code 1008 for oversized audio frame, got ${closeRes.code}`);
        assert(closeRes.reason.includes('exceeds 640 bytes'), `Unexpected reason: ${closeRes.reason}`);
      }
      console.log('   Empty, odd-byte, and oversized audio frames rejected with code 1008.');
    }

    // 17. Duplicate audio.start Rejection (Close code 1008)
    console.log('17. Testing duplicate audio.start rejection (code 1008)...');
    {
      const wsDup = await connectAndAwaitReady(wsUrl, allowedOrigin);
      const startPayload = JSON.stringify({
        type: 'audio.start',
        format: { sampleRate: 16000, channels: 1, bitDepth: 16, encoding: 'pcm_s16le', samplesPerChunk: 320 },
      });
      wsDup.send(startPayload);
      await waitForMessage<AudioReadyMessage>(wsDup, 'audio.ready');

      // Send duplicate audio.start while stream is active
      wsDup.send(startPayload);
      const closeRes = await waitForClose(wsDup);
      assert(closeRes.code === 1008, `Expected code 1008 for duplicate audio.start, got ${closeRes.code}`);
      assert(closeRes.reason.includes('Audio stream already active'), `Unexpected reason: ${closeRes.reason}`);
      console.log('   Duplicate audio.start rejected with code 1008.');
    }

    // 18. audio.stop Validation (No active stream, Mismatched streamId)
    console.log('18. Testing audio.stop validations (code 1008)...');
    {
      // 18A: Stop without active stream
      const wsStopNoStream = await connectAndAwaitReady(wsUrl, allowedOrigin);
      wsStopNoStream.send(JSON.stringify({ type: 'audio.stop', streamId: 'some-fake-stream-id' }));
      const closeResA = await waitForClose(wsStopNoStream);
      assert(closeResA.code === 1008, `Expected code 1008 for stop without stream, got ${closeResA.code}`);
      assert(closeResA.reason.includes('No active audio stream'), `Unexpected reason: ${closeResA.reason}`);

      // 18B: Stop with mismatched streamId
      const wsStopMismatch = await connectAndAwaitReady(wsUrl, allowedOrigin);
      wsStopMismatch.send(JSON.stringify({ type: 'audio.start', sampleRate: 16000, channels: 1, bitDepth: 16, encoding: 'pcm_s16le', samplesPerChunk: 320 }));
      await waitForMessage<AudioReadyMessage>(wsStopMismatch, 'audio.ready');
      wsStopMismatch.send(JSON.stringify({ type: 'audio.stop', streamId: 'wrong-stream-uuid' }));
      const closeResB = await waitForClose(wsStopMismatch);
      assert(closeResB.code === 1008, `Expected code 1008 for streamId mismatch, got ${closeResB.code}`);
      assert(closeResB.reason.includes('streamId mismatch'), `Unexpected reason: ${closeResB.reason}`);
      console.log('   audio.stop validations verified.');
    }

    // 19. Binary Message After audio.stop Rejection (Close code 1003)
    console.log('19. Testing binary message after audio.stop rejection (code 1003)...');
    {
      const wsPostStop = await connectAndAwaitReady(wsUrl, allowedOrigin);
      wsPostStop.send(JSON.stringify({ type: 'audio.start', sampleRate: 16000, channels: 1, bitDepth: 16, encoding: 'pcm_s16le', samplesPerChunk: 320 }));
      const ready = await waitForMessage<AudioReadyMessage>(wsPostStop, 'audio.ready');

      wsPostStop.send(Buffer.alloc(640));
      wsPostStop.send(JSON.stringify({ type: 'audio.stop', streamId: ready.streamId }));
      await waitForMessage<AudioStoppedMessage>(wsPostStop, 'audio.stopped');

      // Send binary frame after stream stopped
      wsPostStop.send(Buffer.alloc(640));
      const closeRes = await waitForClose(wsPostStop);
      assert(closeRes.code === 1003, `Expected code 1003 for binary after stop, got ${closeRes.code}`);
      assert(closeRes.reason.includes('Binary messages are not supported outside active audio stream'), `Unexpected reason: ${closeRes.reason}`);
      console.log('   Binary frame after stop rejected with code 1003.');
    }

    // 20. Interleaved Control Ping/Pong During Streaming
    console.log('20. Testing interleaved control ping/pong during active audio streaming...');
    {
      const wsPingStream = await connectAndAwaitReady(wsUrl, allowedOrigin);
      wsPingStream.send(JSON.stringify({ type: 'audio.start', sampleRate: 16000, channels: 1, bitDepth: 16, encoding: 'pcm_s16le', samplesPerChunk: 320 }));
      const ready = await waitForMessage<AudioReadyMessage>(wsPingStream, 'audio.ready');

      wsPingStream.send(Buffer.alloc(640));
      wsPingStream.send(Buffer.alloc(640));

      const pingReqId = 'ping-during-stream-999';
      wsPingStream.send(JSON.stringify({ type: 'session.ping', requestId: pingReqId }));

      wsPingStream.send(Buffer.alloc(640));
      wsPingStream.send(Buffer.alloc(640));

      const pong = await waitForMessage<SessionPongMessage>(wsPingStream, 'session.pong');
      assert(pong.requestId === pingReqId, `Expected pong requestId ${pingReqId}, got ${pong.requestId}`);

      wsPingStream.send(JSON.stringify({ type: 'audio.stop', streamId: ready.streamId }));
      const stopped = await waitForMessage<AudioStoppedMessage>(wsPingStream, 'audio.stopped');
      assert(stopped.chunksReceived === 4, `Expected 4 chunks, got ${stopped.chunksReceived}`);
      assert(stopped.sampleFrames === 1280, `Expected 1280 samples, got ${stopped.sampleFrames}`);
      assert(stopped.durationMs === 80, `Expected 80 ms, got ${stopped.durationMs}`);

      wsPingStream.close(1000);
      await sleep(30);
      console.log('   Interleaved control ping/pong during audio streaming verified.');
    }

    // 21. Separate Control and Audio Rate Limits
    console.log('21. Testing separate control and audio rate limits...');
    {
      // 21A: 15 audio frames do NOT trip 10-message control limit
      const wsSepRate = await connectAndAwaitReady(wsUrl, allowedOrigin);
      wsSepRate.send(JSON.stringify({ type: 'audio.start', sampleRate: 16000, channels: 1, bitDepth: 16, encoding: 'pcm_s16le', samplesPerChunk: 320 }));
      const ready = await waitForMessage<AudioReadyMessage>(wsSepRate, 'audio.ready');

      for (let i = 0; i < 15; i++) {
        wsSepRate.send(Buffer.alloc(640));
      }

      wsSepRate.send(JSON.stringify({ type: 'session.ping', requestId: 'ping-after-15-audio' }));
      const pong = await waitForMessage<SessionPongMessage>(wsSepRate, 'session.pong');
      assert(pong.requestId === 'ping-after-15-audio', 'Pong must succeed after 15 audio frames');

      wsSepRate.send(JSON.stringify({ type: 'audio.stop', streamId: ready.streamId }));
      const stopped = await waitForMessage<AudioStoppedMessage>(wsSepRate, 'audio.stopped');
      assert(stopped.chunksReceived === 15, `Expected 15 chunks, got ${stopped.chunksReceived}`);

      wsSepRate.close(1000);
      await sleep(30);

      // Set up rate-limited gateway for boundary tests (5 frames per 1000 ms rolling window)
      const { server: rateServer, port: ratePort } = await createEphemeralServer();
      const rateGateway = new SessionGateway({
        allowedOrigin,
        enabled: true,
        audioRateLimitMaxFrames: 5,
        audioRateLimitWindowMs: 1000,
      });
      rateGateway.attachToServer(rateServer);
      const rateWsUrl = `ws://127.0.0.1:${ratePort}/ws/session`;

      // 21B: Exceeding audio-frame rate limit triggers close code 1008
      {
        const wsAudioRate = await connectAndAwaitReady(rateWsUrl, allowedOrigin);
        wsAudioRate.send(JSON.stringify({ type: 'audio.start', sampleRate: 16000, channels: 1, bitDepth: 16, encoding: 'pcm_s16le', samplesPerChunk: 320 }));
        await waitForMessage<AudioReadyMessage>(wsAudioRate, 'audio.ready');

        // Send 8 frames rapidly when limit is 5 frames
        for (let i = 0; i < 8; i++) {
          wsAudioRate.send(Buffer.alloc(640));
        }

        const closeRes = await waitForClose(wsAudioRate);
        assert(closeRes.code === 1008, `Expected code 1008 for audio rate limit, got ${closeRes.code}`);
        assert(closeRes.reason.includes('Audio frame rate limit exceeded'), `Unexpected reason: ${closeRes.reason}`);
      }

      // 21C: Per-connection rate-limit persistence across same-socket stream restart (bypass prevention)
      {
        const wsBypassAttempt = await connectAndAwaitReady(rateWsUrl, allowedOrigin);

        // Stream 1: send exactly 5 frames (filling the rate budget)
        wsBypassAttempt.send(JSON.stringify({ type: 'audio.start', sampleRate: 16000, channels: 1, bitDepth: 16, encoding: 'pcm_s16le', samplesPerChunk: 320 }));
        const ready1 = await waitForMessage<AudioReadyMessage>(wsBypassAttempt, 'audio.ready');

        for (let i = 0; i < 5; i++) {
          wsBypassAttempt.send(Buffer.alloc(640));
        }

        wsBypassAttempt.send(JSON.stringify({ type: 'audio.stop', streamId: ready1.streamId }));
        const stopped1 = await waitForMessage<AudioStoppedMessage>(wsBypassAttempt, 'audio.stopped');
        assert(stopped1.chunksReceived === 5, `Stream 1 expected 5 chunks, got ${stopped1.chunksReceived}`);

        // Stream 2: immediately start on the SAME socket and verify fresh streamId
        wsBypassAttempt.send(JSON.stringify({ type: 'audio.start', sampleRate: 16000, channels: 1, bitDepth: 16, encoding: 'pcm_s16le', samplesPerChunk: 320 }));
        const ready2 = await waitForMessage<AudioReadyMessage>(wsBypassAttempt, 'audio.ready');
        assert(ready2.streamId !== ready1.streamId, 'Stream 2 must receive a fresh streamId');

        // Send 1 frame immediately before the 1000ms rolling window expires
        // With rate-limit persistence, 5 previous frames + 1 frame = 6 frames > 5 limit!
        wsBypassAttempt.send(Buffer.alloc(640));

        const closeRes = await waitForClose(wsBypassAttempt);
        assert(closeRes.code === 1008, `Expected code 1008 for per-connection rate limit, got ${closeRes.code}`);
        assert(
          closeRes.reason.includes('Audio frame rate limit exceeded'),
          `Expected 'Audio frame rate limit exceeded', got '${closeRes.reason}'`
        );
      }

      // 21D: Legitimate same-socket restart succeeds once rolling window has expired
      {
        const wsLegitRestart = await connectAndAwaitReady(rateWsUrl, allowedOrigin);

        // Stream 1: send 5 frames and stop
        wsLegitRestart.send(JSON.stringify({ type: 'audio.start', sampleRate: 16000, channels: 1, bitDepth: 16, encoding: 'pcm_s16le', samplesPerChunk: 320 }));
        const ready1 = await waitForMessage<AudioReadyMessage>(wsLegitRestart, 'audio.ready');

        for (let i = 0; i < 5; i++) {
          wsLegitRestart.send(Buffer.alloc(640));
        }

        wsLegitRestart.send(JSON.stringify({ type: 'audio.stop', streamId: ready1.streamId }));
        const stopped1 = await waitForMessage<AudioStoppedMessage>(wsLegitRestart, 'audio.stopped');
        assert(stopped1.chunksReceived === 5, `Expected 5 chunks in stream 1, got ${stopped1.chunksReceived}`);

        // Wait for the 1000 ms rolling rate-limit window to expire
        await sleep(1100);

        // Stream 2: start on the same socket after window expiry; sending frames must now succeed
        wsLegitRestart.send(JSON.stringify({ type: 'audio.start', sampleRate: 16000, channels: 1, bitDepth: 16, encoding: 'pcm_s16le', samplesPerChunk: 320 }));
        const ready2 = await waitForMessage<AudioReadyMessage>(wsLegitRestart, 'audio.ready');
        assert(ready2.streamId !== ready1.streamId, 'Stream 2 must receive fresh streamId');

        // Send 2 frames in stream 2 (well within the new window)
        wsLegitRestart.send(Buffer.alloc(640));
        wsLegitRestart.send(Buffer.alloc(640));

        wsLegitRestart.send(JSON.stringify({ type: 'audio.stop', streamId: ready2.streamId }));
        const stopped2 = await waitForMessage<AudioStoppedMessage>(wsLegitRestart, 'audio.stopped');
        assert(stopped2.chunksReceived === 2, `Expected 2 chunks in stream 2, got ${stopped2.chunksReceived}`);
        assert(stopped2.sampleFrames === 640, `Expected 640 samples in stream 2, got ${stopped2.sampleFrames}`);
        assert(stopped2.durationMs === 40, `Expected 40 ms duration in stream 2, got ${stopped2.durationMs}`);

        wsLegitRestart.close(1000);
        await sleep(30);
      }

      await rateGateway.close(200);
      await new Promise<void>((r) => rateServer.close(() => r()));
      console.log('   Separate control/audio rate limits, bypass prevention, and window expiry verified.');
    }

    // 22. Disconnect Cleanup with Active Audio Stream
    console.log('22. Testing disconnect cleanup with active audio stream...');
    {
      const wsCleanup = await connectAndAwaitReady(wsUrl, allowedOrigin);
      wsCleanup.send(JSON.stringify({ type: 'audio.start', sampleRate: 16000, channels: 1, bitDepth: 16, encoding: 'pcm_s16le', samplesPerChunk: 320 }));
      await waitForMessage<AudioReadyMessage>(wsCleanup, 'audio.ready');

      wsCleanup.send(Buffer.alloc(640));
      wsCleanup.send(Buffer.alloc(640));

      const connsBefore = gateway.getConnectionCount();
      assert(connsBefore >= 1, 'Expected at least 1 connection');

      wsCleanup.close(1000);
      await sleep(50);

      const connsAfter = gateway.getConnectionCount();
      assert(connsAfter === connsBefore - 1, 'Connection registry must decrement after disconnect');
      console.log('   Disconnect cleanup with active audio stream verified.');
    }

    // 23. Graceful Shutdown with Active Audio Stream
    console.log('23. Testing graceful shutdown closes active audio clients within bounded grace period...');
    const wsClientA = new WebSocket(wsUrl, { headers: { Origin: allowedOrigin } });
    const wsClientB = new WebSocket(wsUrl, { headers: { Origin: allowedOrigin } });
    await Promise.all([
      waitForMessage<SessionReadyMessage>(wsClientA, 'session.ready'),
      waitForMessage<SessionReadyMessage>(wsClientB, 'session.ready'),
    ]);

    // Client A starts audio stream
    wsClientA.send(
      JSON.stringify({
        type: 'audio.start',
        format: { sampleRate: 16000, channels: 1, bitDepth: 16, encoding: 'pcm_s16le', samplesPerChunk: 320 },
      })
    );
    await waitForMessage<AudioReadyMessage>(wsClientA, 'audio.ready');
    wsClientA.send(Buffer.alloc(640));

    assert(gateway.getConnectionCount() === 2, `Expected 2 active clients, got ${gateway.getConnectionCount()}`);

    const closePromises = Promise.all([
      waitForClose(wsClientA),
      waitForClose(wsClientB),
    ]);

    const shutdownStart = Date.now();
    await gateway.close(500); // 500ms bounded grace period
    const shutdownDuration = Date.now() - shutdownStart;

    const [closeA, closeB] = await closePromises;
    assert(closeA.code === 1001, `Client A expected close code 1001, got ${closeA.code}`);
    assert(closeB.code === 1001, `Client B expected close code 1001, got ${closeB.code}`);
    assert(gateway.getConnectionCount() === 0, 'Expected connection registry to be empty after shutdown');
    assert(shutdownDuration < 2000, `Shutdown took unexpectedly long: ${shutdownDuration}ms`);
    console.log(`   Graceful shutdown succeeded in ${shutdownDuration}ms with close code 1001.`);

    console.log('\nAll 23 WebSocket session gateway tests passed successfully!\n');
  } finally {
    await gateway.close(200);
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

runSessionGatewayTests().catch((err) => {
  console.error('\nSession gateway tests failed:');
  console.error(err);
  process.exit(1);
});

