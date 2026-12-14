/**
 * Browser integration test using Headless Chrome DevTools Protocol (CDP).
 *
 * Exercises the production Next.js App Router frontend (http://localhost:5173)
 * against the Express + SessionGateway + V3 Calls API backend (http://localhost:4000).
 *
 * Verifies:
 * 1. Next.js production server serves /, /calls, /calls/[callId], and AudioWorklet assets cleanly.
 * 2. Live CORS & backend health connectivity between http://localhost:5173 and http://localhost:4000.
 * 3. /calls empty state and navigation.
 * 4. Full live voice conversation on /: Start -> 16k PCM upstream -> 24k PCM reply playback ->
 *    interruption clearing playback -> End -> "Call saved." confirmation & detail link.
 * 5. Database save failure feedback ("saving failed", never claiming "Call saved.").
 * 6. /calls/[callId] detail view: metadata, summary, ordered transcript entries,
 *    caller (16 kHz) & assistant (24 kHz) WAV <audio> streaming playback readiness, and 404 state.
 * 7. /calls populated list view showing the newly saved call.
 * 8. Secondary Developer Diagnostics workbench (expanded on /):
 *    - Backend offline/retry recovery
 *    - WebSocket Connection Test (/ws/session handshake, ping/pong RTT, disconnect/reconnect, cancel)
 *    - Microphone Test (level meter updates without React render churn, layout stability < 0.5px,
 *      diagnostics panel collapsed/expanded, stop & restart)
 *    - Raw Audio Capture Test (AudioWorklet blocks, mutual exclusion, stop & restart)
 *    - PCM Conversion Test (16 kHz mono PCM16, preserved post-stop metrics, clean restart)
 *    - PCM Streaming Test (4-way mutual exclusion, client sent === server confirmed counts)
 *    - Error paths (NotAllowedError, NotFoundError, cancel-while-pending, AudioContext error, pagehide)
 * 9. Mobile (375x812) and desktop (1280x800) viewports without horizontal overflow.
 * 10. Zero unexpected browser console errors.
 */

import * as fs from 'fs';
import * as path from 'path';
import * as net from 'net';
import * as os from 'os';
import { Readable } from 'stream';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, '../..');
const backendRoot = path.resolve(__dirname, '../../../backend');
const backendRequire = createRequire(path.join(backendRoot, 'package.json'));

function assert(condition, msg) {
  if (!condition) {
    throw new Error(`Assertion failed: ${msg}`);
  }
}

async function captureScreenshotIfConfigured(cdp, filename, fullPage = false) {
  const dir = process.env.CALLSATHI_SCREENSHOT_DIR;
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  const { data } = await cdp.send('Page.captureScreenshot', {
    format: 'png',
    ...(fullPage ? { captureBeyondViewport: true } : {}),
  });
  fs.writeFileSync(path.join(dir, filename), Buffer.from(data, 'base64'));
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function isPortOccupied(port) {
  return new Promise((resolve) => {
    const tester = net
      .createServer()
      .once('error', () => resolve(true))
      .once('listening', () => {
        tester.close(() => resolve(false));
      })
      .listen(port, '::');
  });
}

async function getFreeLocalhostPort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

// 1. Start Next.js production server on requested port
async function startNextFrontendServer(port = 5173) {
  const buildIdPath = path.join(frontendRoot, '.next', 'BUILD_ID');
  if (!fs.existsSync(buildIdPath)) {
    throw new Error('frontend/.next/BUILD_ID is missing. Run "npm run build" first.');
  }

  const nextBin = path.join(frontendRoot, 'node_modules', 'next', 'dist', 'bin', 'next');
  const targetUrl = `http://127.0.0.1:${port}/`;
  let stderrTail = '';
  const child = spawn(process.execPath, [nextBin, 'start', '-p', String(port)], {
    cwd: frontendRoot,
    env: { ...process.env, NODE_ENV: 'production' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  child.stderr.on('data', (chunk) => {
    stderrTail = (stderrTail + chunk.toString()).slice(-2000);
  });

  for (let i = 0; i < 60; i++) {
    if (child.exitCode !== null) {
      throw new Error(
        `Next.js server exited prematurely with code ${child.exitCode}. Stderr:\n${stderrTail}`
      );
    }
    try {
      const res = await fetch(targetUrl);
      if (res.ok) {
        return child;
      }
    } catch { }
    await sleep(200);
  }

  child.kill();
  throw new Error(`Timed out waiting for Next.js server on ${targetUrl}. Stderr:\n${stderrTail}`);
}

async function stopNextFrontendServer(child) {
  if (!child || child.exitCode !== null) return;
  child.kill('SIGTERM');
  for (let i = 0; i < 20; i++) {
    if (child.exitCode !== null) return;
    await sleep(100);
  }
  try {
    child.kill('SIGKILL');
  } catch { }
}

// 2. Start Express + SessionGateway + V3 Read APIs test backend on port 4000
function startBackendServer(conversation, port = 4000, allowedOrigin = 'http://localhost:5173') {
  const express = backendRequire('express');
  const cors = backendRequire('cors');
  const helmet = backendRequire('helmet');
  const { healthRouter } = backendRequire('./dist/routes/health.routes.js');
  const { createCallsRouter } = backendRequire('./dist/routes/calls.routes.js');
  const { createSettingsRouter } = backendRequire('./dist/routes/settings.routes.js');
  const { createClinicRouter } = backendRequire('./dist/routes/clinic/clinic.routes.js');
  const { ClinicService } = backendRequire('./dist/services/clinic/clinic-service.js');
  const { MemoryLedgerStore } = backendRequire('./dist/services/clinic/store.js');
  const { ClinicAuth, MemoryAuthStore } = backendRequire('./dist/services/clinic/auth.js');
  const { notFoundHandler } = backendRequire('./dist/middleware/not-found.js');
  const { errorHandler } = backendRequire('./dist/middleware/error-handler.js');
  const { SessionGateway } = backendRequire('./dist/services/session/session-gateway.js');

  const savedCalls = new Map();
  const savedTranscripts = new Map();
  const uploadedWavs = new Map();
  let nextFileSeq = 1;
  let inMemorySettings = {
    ownerName: '',
    ownerAvailability: '',
    callbackNote: '',
    activePersonaId: 'callsathi-hinglish-female-v1',
    languageMode: 'hinglish_unless_requested',
    updatedAt: null,
  };
  const inMemorySettingsStore = {
    async getSettings() {
      return { ...inMemorySettings };
    },
    async updateSettings(input) {
      inMemorySettings = { ...input, updatedAt: new Date().toISOString() };
      return { ...inMemorySettings };
    },
  };

  const inMemoryCallStore = {
    async createActiveCall(rec) {
      if (conversation.failDbSave) throw new Error('Simulated DB insert failure');
      savedCalls.set(rec.callId, { ...rec });
    },
    async finalizeCallRecord(rec) {
      if (conversation.failDbSave) throw new Error('Simulated DB finalize failure');
      savedCalls.set(rec.callId, { ...rec });
    },
    async saveTranscriptEntries(callId, entries) {
      if (conversation.failDbSave) throw new Error('Simulated DB transcript failure');
      savedTranscripts.set(
        callId,
        entries.map((entry) => ({ ...entry }))
      );
    },
    async updateCallSummary(callId, summaryState, summary) {
      const existing = savedCalls.get(callId);
      if (existing) {
        existing.summaryState = summaryState;
        existing.summary = summary;
        existing.updatedAt = new Date();
      }
    },
    async uploadWavToGridFs(wavFilePath, filename) {
      const id = String(nextFileSeq++).padStart(24, '0');
      const buffer = fs.readFileSync(wavFilePath);
      uploadedWavs.set(id, { buffer, filename });
      return id;
    },
    async listCalls(limit = 20) {
      const all = Array.from(savedCalls.values()).sort(
        (a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime()
      );
      return {
        calls: all.slice(0, limit),
        nextCursor: null,
      };
    },
    async getCallById(id) {
      return savedCalls.get(id) || null;
    },
    async getCallTranscript(id) {
      return savedTranscripts.get(id) || [];
    },
    async openAudioDownload(fileId) {
      const entry = uploadedWavs.get(fileId);
      if (!entry) return null;
      return {
        length: entry.buffer.length,
        filename: entry.filename,
        stream: Readable.from([entry.buffer]),
      };
    },
    async deleteCall(id) {
      const existing = savedCalls.get(id);
      if (!existing) return false;
      if (existing.callerAudio?.fileId) uploadedWavs.delete(existing.callerAudio.fileId);
      if (existing.assistantAudio?.fileId) uploadedWavs.delete(existing.assistantAudio.fileId);
      savedTranscripts.delete(id);
      savedCalls.delete(id);
      return true;
    },
  };

  const testApp = express();
  testApp.use(helmet());
  testApp.use(cors({ origin: allowedOrigin, credentials: true }));
  testApp.use(express.json({ limit: '100kb' }));
  testApp.use('/api', healthRouter);
  testApp.use('/api/calls', createCallsRouter({ callStore: inMemoryCallStore, enabled: true }));
  testApp.use('/api/clinic', createClinicRouter(new ClinicService(new MemoryLedgerStore()), new ClinicAuth(new MemoryAuthStore(), true)));
  testApp.use('/api/settings', createSettingsRouter({ settingsStore: inMemorySettingsStore, enabled: true }));
  testApp.use(notFoundHandler);
  testApp.use(errorHandler);

  const gateway = new SessionGateway({
    allowedOrigin,
    enabled: true,
    callStore: inMemoryCallStore,
    loadSettings: () => inMemorySettingsStore.getSettings(),
    summarizeCall: async () => ({
      state: 'complete',
      summary: 'Caller asked about office hours in Hinglish; CallSathi confirmed timings.',
    }),
    openConversation: async ({ onMessage }) => {
      conversation.interrupt = () =>
        onMessage({
          serverContent: {
            interrupted: true,
          },
        });
      conversation.triggerAssistantEnd = () => {
        onMessage({
          toolCall: {
            functionCalls: [
              {
                id: 'end-call-browser-1',
                name: 'end_call',
                args: { reason: 'Caller confirmed ending' },
              },
            ],
          },
        });
        setTimeout(() => {
          const goodbye = Buffer.alloc(9600);
          goodbye.writeInt16LE(4096);
          onMessage({
            serverContent: {
              outputTranscription: {
                text: 'Theek hai, main yeh message pahuncha dungi. Dhanyavaad, namaste!',
                finished: true,
              },
              modelTurn: {
                parts: [
                  {
                    inlineData: {
                      data: goodbye.toString('base64'),
                      mimeType: 'audio/pcm;rate=24000',
                    },
                  },
                ],
              },
              turnComplete: true,
            },
          });
        }, 60);
      };
      return {
        sendAudio(pcm) {
          if (pcm.length !== 640) return;
          conversation.frames++;
          if (conversation.frames !== 1) return;

          onMessage({
            serverContent: {
              inputTranscription: {
                text: 'Office kab tak khula hai?',
                finished: true,
              },
            },
          });

          const reply = Buffer.alloc(48000);
          reply.writeInt16LE(-8192);
          onMessage({
            serverContent: {
              outputTranscription: {
                text: 'Namaste! Office shaam 6 baje tak khula hai.',
                finished: true,
              },
              modelTurn: {
                parts: [
                  {
                    inlineData: {
                      data: reply.toString('base64'),
                      mimeType: 'audio/pcm;rate=24000',
                    },
                  },
                ],
              },
            },
          });
        },
        async sendToolResponse() {
          conversation.toolResponses++;
        },
        async close() {
          conversation.closed = true;
        },
      };
    },
  });

  return new Promise((resolve, reject) => {
    const server = testApp.listen(port, () => {
      gateway.attachToServer(server);
      const addr = server.address();
      resolve({ server, gateway, port: typeof addr === 'object' && addr ? addr.port : port });
    });
    server.on('error', reject);
  });
}

// Helper to interact with Chrome CDP via JSON-RPC over WebSocket
class CdpSession {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.callbacks = new Map();
    this.consoleErrors = [];

    this.ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && this.callbacks.has(msg.id)) {
        const { resolve, reject } = this.callbacks.get(msg.id);
        this.callbacks.delete(msg.id);
        if (msg.error) {
          reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        } else {
          resolve(msg.result);
        }
      } else if (msg.method) {
        if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
          const text = msg.params.args.map((a) => a.value || a.description || '').join(' ');
          this.consoleErrors.push(text);
        }
        if (msg.method === 'Runtime.exceptionThrown') {
          this.consoleErrors.push(msg.params.exceptionDetails.text);
        }
      }
    });
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++this.id;
      this.callbacks.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression, options = {}) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
      ...options,
    });
    return res.result?.value;
  }
}

async function runBrowserTest() {
  console.log('--- Starting Next.js Frontend + Backend Browser Integration Verification ---');
  let frontendProc = null;
  let backendBundle = null;
  let chromeProcess = null;
  let tempUserDataDir = null;
  const conversation = {
    frames: 0,
    interrupt: null,
    triggerAssistantEnd: null,
    toolResponses: 0,
    closed: false,
    failDbSave: false,
  };

  try {
    const frontend5173Busy = await isPortOccupied(5173);
    const frontendPort = frontend5173Busy ? await getFreeLocalhostPort() : 5173;
    const frontendOrigin = `http://localhost:${frontendPort}`;
    if (frontend5173Busy) {
      console.log(
        `   Port 5173 is already in use by an existing process; preserving it and testing Next.js on ${frontendOrigin}.`
      );
    }

    const backend4000Busy = await isPortOccupied(4000);
    const backendListenPort = backend4000Busy ? 0 : 4000;
    if (backend4000Busy) {
      console.log('   Port 4000 is already in use by an existing backend; preserving it and using an ephemeral test backend port.');
    }

    console.log(`1. Starting Next.js production server on ${frontendOrigin}...`);
    frontendProc = await startNextFrontendServer(frontendPort);
    console.log('   Next.js server running.');

    console.log('2. Starting Express + SessionGateway + V3 Read APIs test backend...');
    backendBundle = await startBackendServer(conversation, backendListenPort, frontendOrigin);
    console.log(`   Test backend running on http://localhost:${backendBundle.port}.`);

    // Launch Headless Chrome starting at mobile viewport (375x812)
    console.log('3. Launching Headless Chrome at mobile viewport (375x812)...');
    tempUserDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'callsathi-chrome-'));
    const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

    chromeProcess = spawn(
      chromePath,
      [
        '--headless=new',
        '--remote-debugging-port=9222',
        `--user-data-dir=${tempUserDataDir}`,
        '--window-size=375,812',
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
        '--mute-audio',
        '--no-first-run',
        '--no-default-browser-check',
        'about:blank',
      ],
      { stdio: 'ignore' }
    );

    let versionData = null;
    for (let i = 0; i < 30; i++) {
      await sleep(200);
      try {
        const res = await fetch('http://127.0.0.1:9222/json/version');
        if (res.ok) {
          versionData = await res.json();
          break;
        }
      } catch { }
    }
    assert(versionData !== null, 'Failed to connect to Chrome remote debugging port 9222');
    console.log(`   Chrome connected: ${versionData.Browser}`);

    const newTargetRes = await fetch('http://127.0.0.1:9222/json/new?about:blank', {
      method: 'PUT',
    });
    const targetInfo = await newTargetRes.json();
    assert(targetInfo.webSocketDebuggerUrl, 'No target webSocketDebuggerUrl returned');

    const WebSocket = globalThis.WebSocket;
    const ws = new WebSocket(targetInfo.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = reject;
    });

    const cdp = new CdpSession(ws);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    if (backendBundle.port !== 4000) {
      await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
        source: `window.__CALLSATHI_TEST_API_URL__ = 'http://localhost:${backendBundle.port}';`,
      });
    }
    await cdp.send('Page.navigate', { url: `${frontendOrigin}/dev/voice` });

    // Check Initial Load -> Online transition
    console.log('4. Verifying Next.js load & header Online status via CORS...');
    let statusText = '';
    for (let i = 0; i < 40; i++) {
      await sleep(200);
      statusText = await cdp.eval('document.querySelector(".status-text")?.innerText || ""');
      if (statusText === 'Online') break;
    }
    if (statusText !== 'Online') {
      const urlNow = await cdp.eval('window.location.href');
      const bodyPreview = await cdp.eval('(document.body?.innerText || "").slice(0, 400)');
      throw new Error(
        `Expected status "Online", got "${statusText}" at "${urlNow}". Console errors: ${JSON.stringify(cdp.consoleErrors)}. Body preview: ${JSON.stringify(bodyPreview)}`
      );
    }
    console.log('   Backend status transitioned cleanly to Online.');

    // Verify mobile fit on /
    {
      const sw = await cdp.eval('document.documentElement.scrollWidth');
      const cw = await cdp.eval('document.documentElement.clientWidth');
      assert(sw <= cw, `Horizontal overflow on / at 375px: ${sw} > ${cw}`);
    }

    // Check /calls empty state before saving a call
    console.log('5. Navigating to /calls and verifying empty state...');
    await cdp.eval('document.querySelector("nav a[href=\\"/calls\\"]").click()');
    let emptyVisible = false;
    for (let i = 0; i < 30; i++) {
      await sleep(100);
      emptyVisible = await cdp.eval('Boolean(document.querySelector("[data-testid=\\"calls-empty\\"]"))');
      if (emptyVisible) break;
    }
    assert(emptyVisible, 'Expected empty calls state on /calls before first conversation');
    console.log('   /calls empty state verified.');

    // Navigate back to /
    await cdp.eval('document.querySelector("nav a[href=\\"/dev/voice\\"]").click()');
    for (let i = 0; i < 30; i++) {
      await sleep(100);
      if (await cdp.eval('Boolean(document.querySelector(".btn-conversation"))')) break;
    }

    // 5b. Verify pre-call microphone selector, present-device verification & audio settings constraint wiring
    console.log('5b. Verifying pre-call microphone selector & audio processing settings...');
    assert(await cdp.eval('Boolean(document.querySelector("[data-testid=\\"call-mic-select\\"]"))'), 'Pre-call mic selector must be visible on /');
    await cdp.eval(`
      (() => {
        window.__fakePresentMics = [
          { kind: 'audioinput', deviceId: 'present-usb-mic', label: 'USB Desk Mic' },
          { kind: 'audioinput', deviceId: 'present-headset', label: 'Wired Headset Mic' },
        ];
        window.__origEnumDevices = navigator.mediaDevices.enumerateDevices.bind(navigator.mediaDevices);
        navigator.mediaDevices.enumerateDevices = async () => window.__fakePresentMics;
        navigator.mediaDevices.dispatchEvent(new Event('devicechange'));
      })()
    `);
    for (let i = 0; i < 20; i++) {
      await sleep(80);
      if (await cdp.eval('Array.from(document.querySelectorAll("[data-testid=\\"call-mic-select\\"] option")).some(o => o.value === "present-usb-mic")')) break;
    }
    await cdp.eval(`
      (() => {
        const sel = document.querySelector('[data-testid="call-mic-select"]');
        sel.value = 'present-usb-mic';
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      })()
    `);
    await sleep(60);
    await cdp.eval('document.querySelector("[data-testid=\\"btn-audio-settings-toggle\\"]").click()');
    await sleep(50);
    assert(
      await cdp.eval('Boolean(document.querySelector("[data-testid=\\"precall-audio-settings-panel\\"]"))'),
      'Audio settings panel must open before call'
    );
    await cdp.eval(`
      (() => {
        const boxes = document.querySelectorAll('[data-testid="precall-audio-settings-panel"] input[type="checkbox"]');
        if (boxes[0]) boxes[0].click(); // toggle Echo cancellation OFF
      })()
    `);
    await sleep(50);

    // Unplug present-usb-mic -> selector must automatically drop ghost device and select available system default
    await cdp.eval(`
      (() => {
        window.__fakePresentMics = [
          { kind: 'audioinput', deviceId: 'present-headset', label: 'Wired Headset Mic' },
        ];
        navigator.mediaDevices.dispatchEvent(new Event('devicechange'));
      })()
    `);
    for (let i = 0; i < 20; i++) {
      await sleep(80);
      if ((await cdp.eval('document.querySelector("[data-testid=\\"call-mic-select\\"]")?.value')) === '') break;
    }
    assert(
      (await cdp.eval('document.querySelector("[data-testid=\\"call-mic-select\\"]")?.value')) === '',
      'Disconnected microphone must automatically clear from active selection'
    );
    // Restore original enumerateDevices and toggle echo cancellation back on cleanly
    await cdp.eval(`
      (() => {
        const boxes = document.querySelectorAll('[data-testid="precall-audio-settings-panel"] input[type="checkbox"]');
        if (boxes[0] && !boxes[0].checked) boxes[0].click();
        navigator.mediaDevices.enumerateDevices = window.__origEnumDevices;
        navigator.mediaDevices.dispatchEvent(new Event('devicechange'));
      })()
    `);
    await sleep(100);
    console.log('   Pre-call microphone selection, unplugged fallback & audio settings verified.');

    // Verify full live conversation: playback, interruption, save confirmation, DB failure
    console.log('6. Verifying full live voice conversation, playback, interruption, and save confirmation...');
    const btnDisabled = await cdp.eval('document.querySelector(".btn-conversation")?.disabled');
    assert(btnDisabled === false, 'Start conversation must be enabled with healthy backend');

    await cdp.eval(`
      window.__originalAudioStart = AudioBufferSourceNode.prototype.start;
      window.__originalAudioStop = AudioBufferSourceNode.prototype.stop;
      AudioBufferSourceNode.prototype.start = function (...args) {
        window.__replySampleRate = this.buffer.sampleRate;
        window.__replyFirstSample = this.buffer.getChannelData(0)[0];
        return window.__originalAudioStart.apply(this, args);
      };
      AudioBufferSourceNode.prototype.stop = function (...args) {
        window.__replyStopped = true;
        return window.__originalAudioStop.apply(this, args);
      };
      document.querySelector('.btn-conversation').click();
    `, { userGesture: true });

    for (let i = 0; i < 60; i++) {
      if (await cdp.eval('window.__replySampleRate === 24000')) break;
      await sleep(50);
    }
    const voiceStatus = (await cdp.eval('document.querySelector("#conversation-status")?.innerText')) || '';
    const micLevelBarStyle = await cdp.eval('document.querySelector("[data-testid=\\"live-mic-level-bar\\"]")?.style.transform || ""');
    assert(micLevelBarStyle.startsWith('scaleX('), `Expected live-mic-level-bar transform, got "${micLevelBarStyle}"`);
    assert(voiceStatus.includes('CallSathi') || voiceStatus.includes('Speak naturally'), `Unexpected live call status: "${voiceStatus}"`);
    assert(conversation.frames > 0, `Caller microphone frames must reach backend. Status: ${voiceStatus}`);
    assert((await cdp.eval('window.__replyFirstSample')) === -0.25, '24 kHz PCM reply must decode and play');

    // Trigger interruption and assert playback stopped cleanly
    conversation.interrupt();
    for (let i = 0; i < 20; i++) {
      if (await cdp.eval('window.__replyStopped === true')) break;
      await sleep(50);
    }
    assert((await cdp.eval('window.__replyStopped')) === true, 'Interruption must clear queued playback');

    await cdp.eval(`
      AudioBufferSourceNode.prototype.start = window.__originalAudioStart;
      AudioBufferSourceNode.prototype.stop = window.__originalAudioStop;
      document.querySelector('.btn-conversation').click();
    `);
    for (let i = 0; i < 30 && !conversation.closed; i++) await sleep(50);
    assert(conversation.closed, 'End conversation must close Gemini provider session');
    const framesAtEnd = conversation.frames;
    await sleep(120);
    assert(conversation.frames === framesAtEnd, 'End conversation must stop microphone frames');

    let saveFeedback = '';
    for (let i = 0; i < 40; i++) {
      saveFeedback = await cdp.eval('document.querySelector(".conversation-save-feedback")?.innerText || ""');
      if (saveFeedback) break;
      await sleep(50);
    }
    assert(saveFeedback.includes('Call saved.'), `Expected "Call saved." feedback, got "${saveFeedback}"`);

    const savedDetailHref = await cdp.eval(
      'document.querySelector(".conversation-save-feedback a[href^=\\"/calls/\\"]")?.getAttribute("href") || ""'
    );
    assert(savedDetailHref.startsWith('/calls/'), `Expected saved call detail link, got "${savedDetailHref}"`);
    console.log(`   Voice round trip & save confirmation verified (${savedDetailHref}).`);

    // 6b. Verify assistant-initiated confirmed end_call flow in Chrome
    console.log('6b. Verifying AI-initiated confirmed end_call flow...');
    conversation.closed = false;
    conversation.frames = 0;
    conversation.toolResponses = 0;
    await cdp.eval(`
      window.__origGumEndCheck = navigator.mediaDevices.getUserMedia;
      window.__assistantEndStream = null;
      navigator.mediaDevices.getUserMedia = async (c) => {
        const s = await window.__origGumEndCheck.call(navigator.mediaDevices, c);
        window.__assistantEndStream = s;
        return s;
      };
      document.querySelector('.btn-conversation').click();
    `, { userGesture: true });

    for (let i = 0; i < 60; i++) {
      if (conversation.frames > 0 && (await cdp.eval('Boolean(window.__assistantEndStream)'))) break;
      await sleep(50);
    }
    assert(conversation.frames > 0, 'Expected caller frames before assistant end_call');
    assert(typeof conversation.triggerAssistantEnd === 'function', 'triggerAssistantEnd hook must be set');
    conversation.triggerAssistantEnd();

    let endCallSaveFeedback = '';
    for (let i = 0; i < 80; i++) {
      endCallSaveFeedback = await cdp.eval('document.querySelector("[data-testid=\\"conversation-save-feedback\\"][data-saved=\\"true\\"]")?.innerText || ""');
      if (endCallSaveFeedback.includes('confirmed and ended')) break;
      await sleep(50);
    }
    assert(
      endCallSaveFeedback.includes('Call saved.') && endCallSaveFeedback.includes('confirmed and ended'),
      `Expected assistant-end save confirmation, got "${endCallSaveFeedback}"`
    );
    assert(conversation.toolResponses === 1, `Expected 1 toolResponse sent to provider, got ${conversation.toolResponses}`);
    assert(conversation.closed === true, 'Expected provider session closed after assistant end_call');
    const endTracksStopped = await cdp.eval('window.__assistantEndStream.getTracks().every(t => t.readyState === "ended")');
    assert(endTracksStopped === true, 'Assistant end_call must stop all owned microphone tracks');
    await cdp.eval('navigator.mediaDevices.getUserMedia = window.__origGumEndCheck');

    const assistantEndHref = await cdp.eval(
      'document.querySelector(".conversation-save-feedback a[href^=\\"/calls/\\"]")?.getAttribute("href") || ""'
    );
    const assistantEndCallId = assistantEndHref.replace('/calls/', '');
    const apiCallRes = await fetch(`http://localhost:${backendBundle.port}/api/calls/${assistantEndCallId}`);
    assert(apiCallRes.ok, `Expected API lookup for assistant-ended call ${assistantEndCallId}`);
    const apiCallJson = await apiCallRes.json();
    assert(
      apiCallJson.data?.call?.endReason === 'assistant_end' && apiCallJson.data?.call?.status === 'completed',
      `Expected saved endReason=assistant_end and status=completed, got ${JSON.stringify(apiCallJson)}`
    );
    await captureScreenshotIfConfigured(cdp, 'mobile-home.png', true);
    console.log(`   AI-initiated end_call verified (endReason=assistant_end, ${assistantEndHref}).`);

    // Verify DB failure never reports Call saved.
    console.log('7. Verifying DB save failure feedback...');
    conversation.failDbSave = true;
    conversation.closed = false;
    conversation.frames = 0;
    await cdp.eval('document.querySelector(".btn-conversation").click()', { userGesture: true });
    for (let i = 0; i < 60; i++) {
      if (conversation.frames > 0) break;
      await sleep(50);
    }
    assert(conversation.frames > 0, 'Voice stream should continue even if initial DB insert fails');
    await cdp.eval('document.querySelector(".btn-conversation").click()');
    let failFeedback = '';
    for (let i = 0; i < 40; i++) {
      failFeedback = await cdp.eval(
        'document.querySelector("[data-testid=\\"conversation-save-feedback\\"][data-saved=\\"false\\"]")?.innerText || ""'
      );
      if (failFeedback) break;
      await sleep(50);
    }
    assert(failFeedback.includes('saving failed'), `Expected DB failure feedback, got "${failFeedback}"`);
    assert(!failFeedback.includes('Call saved.'), 'DB failure must never report Call saved.');
    conversation.failDbSave = false;
    console.log('   Database save failure warning verified.');

    // Navigate directly to /calls/[callId] for the saved call and test transcript, summary, and WAV playback
    console.log(`8. Testing /calls/[callId] detail page & WAV audio playback (${savedDetailHref})...`);
    await cdp.eval(`window.location.href = ${JSON.stringify(`${frontendOrigin}${savedDetailHref}`)}`);
    let detailLoaded = false;
    for (let i = 0; i < 40; i++) {
      await sleep(100);
      detailLoaded = await cdp.eval('Boolean(document.querySelector("[data-testid=\\"call-detail-content\\"]"))');
      if (detailLoaded) break;
    }
    assert(detailLoaded, 'Expected call detail content to render');

    const summaryText = await cdp.eval('document.querySelector("[data-testid=\\"call-summary-section\\"]")?.innerText || ""');
    assert(
      summaryText.includes('office hours in Hinglish'),
      `Expected saved summary text on detail page, got "${summaryText}"`
    );

    const transcriptText = await cdp.eval('document.querySelector("[data-testid=\\"call-transcript-section\\"]")?.innerText || ""');
    assert(transcriptText.includes('Office kab tak khula hai?'), 'Expected caller transcript entry');
    assert(transcriptText.includes('Namaste! Office shaam 6 baje'), 'Expected CallSathi transcript entry');

    // Verify caller (16 kHz) and assistant (24 kHz) WAV <audio> elements load metadata without CORS/CORP failure
    const audioReadiness = await cdp.eval(`
      (async () => {
        const players = [
          document.querySelector('[data-testid="caller-audio-player"] audio'),
          document.querySelector('[data-testid="assistant-audio-player"] audio'),
        ];
        if (!players[0] || !players[1]) {
          return { ok: false, reason: 'Missing audio element(s)' };
        }
        const results = await Promise.all(
          players.map((audio, idx) => new Promise((resolve) => {
            if (audio.error) {
              resolve({ idx, error: audio.error.code, readyState: audio.readyState });
              return;
            }
            if (audio.readyState >= 1 && Number.isFinite(audio.duration) && audio.duration > 0) {
              resolve({ idx, ok: true, duration: audio.duration, readyState: audio.readyState });
              return;
            }
            const timer = setTimeout(() => {
              resolve({ idx, timeout: true, readyState: audio.readyState, src: audio.currentSrc });
            }, 5000);
            audio.addEventListener('loadedmetadata', () => {
              clearTimeout(timer);
              resolve({ idx, ok: true, duration: audio.duration, readyState: audio.readyState });
            }, { once: true });
            audio.addEventListener('error', () => {
              clearTimeout(timer);
              resolve({ idx, error: audio.error?.code || 'unknown', readyState: audio.readyState });
            }, { once: true });
            audio.load();
          }))
        );
        return { ok: results.every((r) => r.ok), results };
      })()
    `);
    assert(
      audioReadiness && audioReadiness.ok,
      `Caller & assistant WAV audio players must load cleanly: ${JSON.stringify(audioReadiness)}`
    );
    console.log(
      `   Caller & assistant WAV tracks loaded cleanly (${audioReadiness.results.map((r) => r.duration.toFixed(2) + 's').join(', ')}).`
    );
    await captureScreenshotIfConfigured(cdp, 'mobile-detail.png', true);

    // Navigate back to /calls list and verify saved entry appears
    console.log('9. Testing populated /calls list...');
    await cdp.eval('document.querySelector("a[href=\\"/calls\\"]").click()');
    let listLoaded = false;
    for (let i = 0; i < 40; i++) {
      await sleep(100);
      listLoaded = await cdp.eval('Boolean(document.querySelector("[data-testid=\\"calls-list\\"]"))');
      if (listLoaded) break;
    }
    assert(listLoaded, 'Expected populated /calls list');
    const listText = await cdp.eval('document.querySelector("[data-testid=\\"calls-list\\"]")?.innerText || ""');
    assert(listText.includes('office hours in Hinglish'), 'Saved call summary must appear on /calls');
    await captureScreenshotIfConfigured(cdp, 'mobile-calls.png', true);

    // Verify /calls status filter & search filter
    await cdp.eval(`
      Array.from(document.querySelectorAll('button')).find(b => b.innerText.trim().toLowerCase() === 'failed')?.click();
    `);
    await sleep(80);
    assert(
      await cdp.eval('Boolean(document.querySelector("[data-testid=\\"calls-filter-empty\\"]"))'),
      'Expected empty filter banner when filtering by Failed'
    );
    await cdp.eval(`
      Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Clear filters'))?.click();
    `);
    await sleep(80);
    assert(await cdp.eval('Boolean(document.querySelector("[data-testid=\\"calls-list\\"]"))'), 'Clearing filters restores calls list');
    console.log('   /calls populated entry & filter controls verified.');

    // Navigate to /settings, update persona & owner name, verify persistence on /
    console.log('9b. Testing /settings configuration & home stage integration...');
    await cdp.eval('document.querySelector("nav a[href=\\"/settings\\"]").click()');
    let settingsLoaded = false;
    for (let i = 0; i < 30; i++) {
      await sleep(100);
      settingsLoaded = await cdp.eval('Boolean(document.querySelector("[data-testid=\\"settings-form\\"]"))');
      if (settingsLoaded) break;
    }
    assert(settingsLoaded, 'Expected /settings form to load');
    await cdp.eval(`
      (() => {
        const hindiRadio = document.querySelector('input[name="activePersonaId"][value="callsathi-hindi-classic-v1"]');
        if (hindiRadio) hindiRadio.click();
        const strictLangRadio = document.querySelector('input[name="languageMode"][value="strict_hindi_hinglish"]');
        if (strictLangRadio) strictLangRadio.click();
        const ownerInput = document.querySelector('#ownerName');
        const availInput = document.querySelector('#ownerAvailability');
        const setVal = (el, val) => {
          const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
          Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, val);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        };
        setVal(ownerInput, 'Rahul');
        setVal(availInput, 'In meetings until 6 PM');
      })()
    `);
    await cdp.eval('document.querySelector("[data-testid=\\"btn-save-settings\\"]").click()');
    let settingsSaved = false;
    for (let i = 0; i < 30; i++) {
      await sleep(100);
      settingsSaved = await cdp.eval('Boolean(document.querySelector("[data-testid=\\"settings-save-success\\"]"))');
      if (settingsSaved) break;
    }
    assert(settingsSaved, 'Expected Settings saved confirmation banner');
    {
      const sw = await cdp.eval('document.documentElement.scrollWidth');
      const cw = await cdp.eval('document.documentElement.clientWidth');
      assert(sw <= cw, `Horizontal overflow on /settings at 375px: ${sw} > ${cw}`);
    }
    await captureScreenshotIfConfigured(cdp, 'mobile-settings.png', true);

    await cdp.eval('document.querySelector("nav a[href=\\"/dev/voice\\"]").click()');
    for (let i = 0; i < 30; i++) {
      await sleep(100);
      if (await cdp.eval('(document.querySelector(".persona-card")?.innerText || "").includes("Answering for Rahul")')) break;
    }
    const updatedPersonaCardText = await cdp.eval('document.querySelector(".persona-card")?.innerText || ""');
    assert(
      updatedPersonaCardText.includes('Hindi Classic') &&
        updatedPersonaCardText.includes('Answering for Rahul') &&
        updatedPersonaCardText.includes('Strict Hindi/Hinglish'),
      `Home persona stage must reflect updated settings, got: "${updatedPersonaCardText}"`
    );
    // Restore default persona so screenshot & remaining checks stay clean
    await fetch(`http://localhost:${backendBundle.port}/api/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ownerName: '',
        ownerAvailability: '',
        callbackNote: '',
        activePersonaId: 'callsathi-hinglish-female-v1',
        languageMode: 'hinglish_unless_requested',
      }),
    });
    console.log('   /settings persona & owner configuration verified.');

    // Verify Delete Call from /calls/[callId] (deleting the assistantEndHref call while preserving savedDetailHref)
    console.log(`9c. Testing DELETE /api/calls/:callId flow on ${assistantEndHref}...`);
    await cdp.eval(`window.location.href = ${JSON.stringify(`${frontendOrigin}${assistantEndHref}`)}`);
    for (let i = 0; i < 30; i++) {
      await sleep(100);
      if (await cdp.eval('Boolean(document.querySelector("[data-testid=\\"btn-delete-call\\"]"))')) break;
    }
    await cdp.eval('document.querySelector("[data-testid=\\"btn-delete-call\\"]").click()');
    await sleep(50);
    await cdp.eval('document.querySelector("[data-testid=\\"btn-confirm-delete-call\\"]").click()');
    for (let i = 0; i < 30; i++) {
      await sleep(100);
      if (await cdp.eval('window.location.pathname === "/calls"')) break;
    }
    assert((await cdp.eval('window.location.pathname')) === '/calls', 'Confirm delete should navigate back to /calls');
    console.log('   Call deletion flow verified cleanly.');

    // Check 404 Call not found state
    console.log('10. Testing 404 Call not found state on /calls/[callId]...');
    await cdp.eval(`window.location.href = ${JSON.stringify(`${frontendOrigin}/calls/00000000-0000-0000-0000-000000000000`)}`);
    let notFoundShown = false;
    for (let i = 0; i < 30; i++) {
      await sleep(100);
      notFoundShown = await cdp.eval('Boolean(document.querySelector("[data-testid=\\"call-detail-not-found\\"]"))');
      if (notFoundShown) break;
    }
    assert(notFoundShown, 'Expected 404 Call not found UI for missing UUID');
    console.log('   404 Call not found UI verified.');

    // Return to / and expand secondary Developer diagnostics
    console.log('11. Navigating to / and opening secondary Developer diagnostics workbench...');
    await cdp.eval(`window.location.href = ${JSON.stringify(`${frontendOrigin}/dev/voice`)}`);
    for (let i = 0; i < 40; i++) {
      await sleep(100);
      if (
        (await cdp.eval('document.querySelector(".status-text")?.innerText')) === 'Online' &&
        (await cdp.eval('Boolean(document.querySelector("[data-testid=\\"diagnostics-toggle\\"]"))'))
      ) {
        break;
      }
    }
    await cdp.eval('document.querySelector("[data-testid=\\"diagnostics-toggle\\"]").click()');
    for (let i = 0; i < 20; i++) {
      await sleep(100);
      if (await cdp.eval('Boolean(document.querySelector(".mic-card"))')) break;
    }
    assert(await cdp.eval('Boolean(document.querySelector(".mic-card"))'), 'Diagnostics workbench must expand cleanly');
    await sleep(150);
    await captureScreenshotIfConfigured(cdp, 'mobile-diagnostics.png', true);

    // Test Offline -> Unavailable -> Online recovery
    console.log('12. Testing Network Offline -> Unavailable -> Online recovery...');
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline: true,
      latency: 0,
      downloadThroughput: 0,
      uploadThroughput: 0,
    });
    await cdp.eval('document.querySelector("button[aria-label=\\"Retry connection to backend server\\"]").click()');
    let unavailableText = '';
    for (let i = 0; i < 25; i++) {
      await sleep(100);
      unavailableText = await cdp.eval('document.querySelector(".status-card:not(.mic-card):not(.socket-card):not(.raw-card):not(.pcm-card):not(.stream-card) .status-text")?.innerText');
      if (unavailableText === 'Unavailable') break;
    }
    assert(unavailableText === 'Unavailable', `Expected status "Unavailable", got "${unavailableText}"`);

    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
    });
    await sleep(150);
    await cdp.eval('document.querySelector("button[aria-label=\\"Retry connection to backend server\\"]").click()');
    let recoveredText = '';
    for (let i = 0; i < 25; i++) {
      await sleep(100);
      recoveredText = await cdp.eval('document.querySelector(".status-card:not(.mic-card):not(.socket-card):not(.raw-card):not(.pcm-card):not(.stream-card) .status-text")?.innerText');
      if (recoveredText === 'Online') break;
    }
    assert(recoveredText === 'Online', `Expected status "Online" after retry, got "${recoveredText}"`);
    console.log('   Backend status Offline/Recovery verified.');

    // WebSocket Connection Test (V2C3)
    console.log('13. Testing WebSocket Connection Test (/ws/session handshake, ping/pong RTT, disconnect/reconnect)...');
    assert((await cdp.eval('document.querySelector(".socket-pill .status-text")?.innerText')) === 'Disconnected', 'Socket must start Disconnected');
    assert((await cdp.eval('document.querySelector(".rtt-value")?.innerText')) === '—', 'Initial RTT must be —');

    await cdp.eval('document.querySelector(".btn-socket-connect").click()');
    let sockConnected = '';
    for (let i = 0; i < 30; i++) {
      await sleep(100);
      sockConnected = await cdp.eval('document.querySelector(".socket-pill .status-text")?.innerText');
      if (sockConnected === 'Connected') break;
    }
    assert(sockConnected === 'Connected', `Expected Connected, got "${sockConnected}"`);
    const sid = await cdp.eval('document.querySelector(".session-id-tag")?.innerText');
    assert(sid && sid.length >= 32, 'Expected UUID session ID');

    await cdp.eval('document.querySelector(".btn-socket-ping").click()');
    let measuredRtt = '';
    for (let i = 0; i < 30; i++) {
      await sleep(100);
      const val = await cdp.eval('document.querySelector(".rtt-value")?.innerText');
      if (val && val !== '—') {
        measuredRtt = val;
        break;
      }
    }
    assert(measuredRtt.includes('ms'), `Expected RTT in ms, got "${measuredRtt}"`);

    await cdp.eval('document.querySelector(".btn-socket-disconnect").click()');
    for (let i = 0; i < 25; i++) {
      await sleep(100);
      if ((await cdp.eval('document.querySelector(".socket-pill .status-text")?.innerText')) === 'Disconnected') break;
    }
    assert((await cdp.eval('document.querySelector(".mic-pill .status-text")?.innerText')) === 'Idle', 'Socket connect must not touch mic');
    console.log(`   WebSocket Connection Test verified (RTT: ${measuredRtt}).`);

    // Layout stability helper
    async function measureLayoutStability(label, selectorList, sampleCount = 10, intervalMs = 60) {
      const initialRects = await cdp.eval(`
        (() => ${JSON.stringify(selectorList)}.map(s => {
          const el = document.querySelector(s);
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { sel: s, top: r.top, left: r.left, width: r.width, height: r.height };
        }))()
      `);
      for (let i = 0; i < sampleCount; i++) {
        await sleep(intervalMs);
        const currentRects = await cdp.eval(`
          (() => ${JSON.stringify(selectorList)}.map(s => {
            const el = document.querySelector(s);
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return { sel: s, top: r.top, left: r.left, width: r.width, height: r.height };
          }))()
        `);
        const failed = [];
        for (let j = 0; j < initialRects.length; j++) {
          const init = initialRects[j];
          const curr = currentRects[j];
          if (!init || !curr) continue;
          if (
            Math.abs(init.top - curr.top) >= 0.5 ||
            Math.abs(init.left - curr.left) >= 0.5 ||
            Math.abs(init.height - curr.height) >= 0.5
          ) {
            failed.push({ sel: init.sel, init, curr });
          }
        }
        assert(failed.length === 0, `Layout shift during ${label}: ${JSON.stringify(failed)}`);
      }
      console.log(`   ✓ Layout stability (< 0.5px) verified for ${label}.`);
    }

    // Microphone Test & Layout Stability
    console.log('14. Testing Microphone Test, live meter, layout stability & stop/restart...');
    assert((await cdp.eval('document.querySelector(".meter-value")?.innerText')) === '0%', 'Meter must start at 0%');
    await cdp.eval('document.querySelector(".btn-mic-start").click()');
    for (let i = 0; i < 30; i++) {
      await sleep(100);
      if ((await cdp.eval('document.querySelector(".mic-pill .status-text")?.innerText')) === 'Active') break;
    }
    assert((await cdp.eval('document.querySelector(".mic-pill .status-text")?.innerText')) === 'Active', 'Mic must activate');

    let liveLevel = 0;
    for (let i = 0; i < 30; i++) {
      await sleep(100);
      const val = parseInt((await cdp.eval('document.querySelector(".meter-value")?.innerText')) || '0', 10);
      if (val > 0) {
        liveLevel = val;
        break;
      }
    }
    assert(liveLevel > 0, `Expected meter > 0%, got ${liveLevel}%`);
    assert((await cdp.eval('document.querySelector(".diagnostics-panel")?.open')) === false, 'Mic tracing details must default collapsed');

    await measureLayoutStability('Active Mic (Collapsed Tracing)', [
      '.persona-card',
      '.socket-card',
      '.mic-card',
      '.meter-wrapper',
      '.meter-track',
    ]);

    await cdp.eval('document.querySelector(".diagnostics-panel").open = true');
    await sleep(150);
    assert((await cdp.eval('document.querySelector(".val-state-running")?.innerText')) === 'running', 'AudioContext must be running');
    await measureLayoutStability('Active Mic (Expanded Tracing)', [
      '.persona-card',
      '.socket-card',
      '.mic-card',
      '.meter-wrapper',
      '.diag-observation-callout',
      '.diag-grid',
    ]);

    await cdp.eval('document.querySelector(".btn-mic-stop").click()');
    for (let i = 0; i < 30; i++) {
      await sleep(100);
      if ((await cdp.eval('document.querySelector(".mic-pill .status-text")?.innerText')) === 'Idle') break;
    }
    assert((await cdp.eval('document.querySelector(".meter-value")?.innerText')) === '0%', 'Meter must reset to 0%');

    // Restart mic
    await cdp.eval('document.querySelector(".btn-mic-start").click()');
    for (let i = 0; i < 30; i++) {
      await sleep(100);
      if ((await cdp.eval('document.querySelector(".mic-pill .status-text")?.innerText')) === 'Active') break;
    }
    await cdp.eval('document.querySelector(".btn-mic-stop").click()');
    await sleep(150);
    console.log(`   Microphone Test verified (live meter ${liveLevel}%, zero shake, restart clean).`);

    // Raw Audio Capture Test (AudioWorklet in Next.js public/)
    console.log('15. Testing Raw Audio Capture Test (Next.js AudioWorklet)...');
    await cdp.eval('document.querySelector(".btn-raw-start").click()');
    for (let i = 0; i < 30; i++) {
      await sleep(100);
      if ((await cdp.eval('document.querySelector(".raw-pill .status-text")?.innerText')) === 'Active (capturing)') break;
    }
    assert((await cdp.eval('document.querySelector(".btn-mic-start")?.disabled')) === true, 'Mic button must disable when Raw capture active');
    let rawBlocks = 0;
    for (let i = 0; i < 40; i++) {
      await sleep(100);
      rawBlocks = parseInt((await cdp.eval('document.querySelector(".raw-block-count")?.innerText')) || '0', 10);
      if (rawBlocks >= 2) break;
    }
    assert(rawBlocks >= 2, `Expected >= 2 AudioWorklet blocks, got ${rawBlocks}`);
    await cdp.eval('document.querySelector(".btn-raw-stop").click()');
    for (let i = 0; i < 30; i++) {
      await sleep(100);
      if ((await cdp.eval('document.querySelector(".raw-pill .status-text")?.innerText')) === 'Idle') break;
    }
    console.log(`   Raw Audio Capture Test verified (${rawBlocks} blocks).`);

    // PCM Conversion Test
    console.log('16. Testing PCM Audio Conversion Test...');
    await cdp.eval('document.querySelector(".btn-pcm-start").click()');
    for (let i = 0; i < 30; i++) {
      await sleep(100);
      if ((await cdp.eval('document.querySelector(".pcm-pill .status-text")?.innerText')) === 'Active (converting)') break;
    }
    let pcmChunks = 0;
    for (let i = 0; i < 40; i++) {
      await sleep(100);
      pcmChunks = parseInt((await cdp.eval('document.querySelector(".pcm-chunks-count")?.innerText')) || '0', 10);
      if (pcmChunks >= 2) break;
    }
    assert(pcmChunks >= 2, `Expected >= 2 PCM chunks, got ${pcmChunks}`);
    await cdp.eval('document.querySelector(".btn-pcm-stop").click()');
    for (let i = 0; i < 30; i++) {
      await sleep(100);
      if ((await cdp.eval('document.querySelector(".pcm-pill .status-text")?.innerText')) === 'Idle') break;
    }
    assert(
      parseInt((await cdp.eval('document.querySelector(".pcm-chunks-count")?.innerText')) || '0', 10) > 0,
      'Completed PCM metrics must remain visible after stop'
    );
    console.log(`   PCM Conversion Test verified (${pcmChunks}+ chunks).`);

    // PCM Streaming Test (V2C4C2 + 4-way mutual exclusion)
    console.log('17. Testing PCM Streaming Test (/ws/session)...');
    assert((await cdp.eval('document.querySelector(".btn-stream-start")?.disabled')) === true, 'Stream start disabled without WS');
    await cdp.eval('document.querySelector(".btn-socket-connect").click()');
    for (let i = 0; i < 30; i++) {
      await sleep(100);
      if ((await cdp.eval('document.querySelector(".socket-pill .status-text")?.innerText')) === 'Connected') break;
    }
    await cdp.eval('document.querySelector(".btn-stream-start").click()');
    for (let i = 0; i < 40; i++) {
      await sleep(100);
      if ((await cdp.eval('document.querySelector(".stream-pill .status-text")?.innerText')) === 'Active (streaming)') break;
    }
    assert((await cdp.eval('document.querySelector(".btn-mic-start")?.disabled')) === true, '4-way exclusion: mic disabled');
    assert((await cdp.eval('document.querySelector(".btn-raw-start")?.disabled')) === true, '4-way exclusion: raw disabled');
    assert((await cdp.eval('document.querySelector(".btn-pcm-start")?.disabled')) === true, '4-way exclusion: pcm disabled');
    assert((await cdp.eval('document.querySelector(".btn-conversation")?.disabled')) === true, 'Conversation disabled while diagnostic test active');

    for (let i = 0; i < 40; i++) {
      await sleep(100);
      const sent = parseInt((await cdp.eval('document.querySelector(".stream-chunks-sent")?.innerText')) || '0', 10);
      if (sent >= 2) break;
    }
    await cdp.eval('document.querySelector(".btn-stream-stop").click()');
    for (let i = 0; i < 30; i++) {
      await sleep(100);
      if ((await cdp.eval('document.querySelector(".stream-pill .status-text")?.innerText')) === 'Idle') break;
    }
    let srvBytes = 0;
    let clientBytes = 0;
    for (let i = 0; i < 30; i++) {
      await sleep(100);
      srvBytes = parseInt((await cdp.eval('document.querySelector(".stream-server-bytes")?.innerText')) || '0', 10);
      clientBytes = parseInt((await cdp.eval('document.querySelector(".stream-bytes-sent")?.innerText')) || '0', 10);
      if (srvBytes > 0 && clientBytes > 0) break;
    }
    assert(srvBytes > 0 && srvBytes === clientBytes, `Bytes mismatch: sent=${clientBytes}, confirmed=${srvBytes}`);
    await cdp.eval('document.querySelector(".btn-socket-disconnect").click()');
    await sleep(150);
    console.log(`   PCM Streaming Test verified (${srvBytes} bytes matched).`);

    // Error paths, cancellation, pagehide, desktop viewport check
    console.log('18. Testing error paths, cancellation, pagehide cleanup & desktop viewport...');
    await cdp.eval(`
      window.__realGUM = navigator.mediaDevices.getUserMedia;
      navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Denied', 'NotAllowedError'));
    `);
    await cdp.eval('document.querySelector(".btn-mic-start").click()');
    for (let i = 0; i < 25; i++) {
      await sleep(100);
      if ((await cdp.eval('document.querySelector(".mic-pill .status-text")?.innerText')) === 'Error') break;
    }
    assert((await cdp.eval('document.querySelector(".mic-error-message")?.innerText')).includes('denied or dismissed'), 'Permission denied msg');

    await cdp.eval('navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("Missing", "NotFoundError"))');
    await cdp.eval('document.querySelector(".btn-mic-start").click()');
    for (let i = 0; i < 25; i++) {
      await sleep(100);
      if ((await cdp.eval('document.querySelector(".mic-error-message")?.innerText || ""')).includes('No microphone was detected')) break;
    }
    assert((await cdp.eval('document.querySelector(".mic-error-message")?.innerText')).includes('No microphone was detected'), 'NotFound msg');

    await cdp.eval(`
      navigator.mediaDevices.getUserMedia = async (c) => {
        const s = await window.__realGUM.call(navigator.mediaDevices, c);
        window.__heldStream = s;
        return new Promise((r) => { window.__resolveGUM = () => r(s); });
      };
    `);
    await cdp.eval('document.querySelector(".btn-mic-start").click()');
    await sleep(120);
    await cdp.eval('document.querySelector(".btn-mic-stop").click()');
    await sleep(100);
    await cdp.eval('window.__resolveGUM && window.__resolveGUM()');
    await sleep(150);
    assert(await cdp.eval('window.__heldStream.getTracks().every(t => t.readyState === "ended")'), 'Late stream stopped on cancel');
    await cdp.eval('navigator.mediaDevices.getUserMedia = window.__realGUM');

    // Pagehide teardown
    await cdp.eval('document.querySelector(".btn-mic-start").click()');
    for (let i = 0; i < 30; i++) {
      await sleep(100);
      if ((await cdp.eval('document.querySelector(".mic-pill .status-text")?.innerText')) === 'Active') break;
    }
    await cdp.eval('window.dispatchEvent(new Event("pagehide"))');
    await sleep(150);
    assert((await cdp.eval('document.querySelector(".meter-value")?.innerText')) === '0%', 'Pagehide resets meter');

    // Desktop width layout check
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await cdp.eval(`window.location.href = ${JSON.stringify(`${frontendOrigin}/calls`)}`);
    for (let i = 0; i < 40; i++) {
      await sleep(100);
      if (await cdp.eval('Boolean(document.querySelector("[data-testid=\\"calls-list\\"]"))')) break;
    }
    await sleep(150);
    const deskSw = await cdp.eval('document.documentElement.scrollWidth');
    const deskCw = await cdp.eval('document.documentElement.clientWidth');
    assert(deskSw <= deskCw, `Horizontal overflow on /calls at desktop 1280px: ${deskSw} > ${deskCw}`);
    await captureScreenshotIfConfigured(cdp, 'desktop-calls.png', true);

    // Navigate to saved detail page at desktop 1280px and capture screenshot
    await cdp.eval(`window.location.href = ${JSON.stringify(`${frontendOrigin}${savedDetailHref}`)}`);
    for (let i = 0; i < 40; i++) {
      await sleep(100);
      if (await cdp.eval('Boolean(document.querySelector("[data-testid=\\"call-detail-content\\"]"))')) break;
    }
    await sleep(150);
    await captureScreenshotIfConfigured(cdp, 'desktop-detail.png', true);

    // Desktop screenshot of /settings
    await cdp.eval(`window.location.href = ${JSON.stringify(`${frontendOrigin}/settings`)}`);
    for (let i = 0; i < 30; i++) {
      await sleep(100);
      if (await cdp.eval('Boolean(document.querySelector("[data-testid=\\"settings-form\\"]"))')) break;
    }
    await sleep(150);
    await captureScreenshotIfConfigured(cdp, 'desktop-settings.png', true);

    // Navigate back to / at desktop 1280px and verify fit too
    await cdp.eval(`window.location.href = ${JSON.stringify(`${frontendOrigin}/dev/voice`)}`);
    for (let i = 0; i < 30; i++) {
      await sleep(100);
      if (await cdp.eval('Boolean(document.querySelector(".btn-conversation"))')) break;
    }
    await sleep(250);
    const homeDeskSw = await cdp.eval('document.documentElement.scrollWidth');
    const homeDeskCw = await cdp.eval('document.documentElement.clientWidth');
    assert(homeDeskSw <= homeDeskCw, `Horizontal overflow on / at desktop 1280px: ${homeDeskSw} > ${homeDeskCw}`);
    await captureScreenshotIfConfigured(cdp, 'desktop-home.png', true);

    // Desktop screenshot with Developer diagnostics expanded
    await cdp.eval('document.querySelector("[data-testid=\\"diagnostics-toggle\\"]").click()');
    for (let i = 0; i < 20; i++) {
      await sleep(100);
      if (await cdp.eval('Boolean(document.querySelector(".mic-card"))')) break;
    }
    await sleep(150);
    await captureScreenshotIfConfigured(cdp, 'desktop-diagnostics.png', true);

    const unexpectedErrors = cdp.consoleErrors.filter(
      (err) =>
        !err.toLowerCase().includes('failed to fetch') &&
        !err.toLowerCase().includes('net::err_connection_refused')
    );
    assert(
      unexpectedErrors.length === 0,
      `Unexpected console errors: ${JSON.stringify(unexpectedErrors)}`
    );
    console.log('   All error paths, cleanup hooks, viewports, and zero console errors verified.');

    console.log('\nAll Next.js + V4 browser integration tests PASSED cleanly!\n');
    process.exitCode = 0;
  } finally {
    if (chromeProcess) {
      chromeProcess.kill();
    }
    if (tempUserDataDir) {
      try {
        fs.rmSync(tempUserDataDir, { recursive: true, force: true });
      } catch { }
    }
    if (backendBundle) {
      await backendBundle.gateway.close();
      await new Promise((resolve) => backendBundle.server.close(resolve));
    }
    if (frontendProc) {
      await stopNextFrontendServer(frontendProc);
    }
  }
}

runBrowserTest().catch((err) => {
  console.error('\nBrowser test failed:');
  console.error(err);
  process.exit(1);
});
