import { WebSocket } from 'ws';
import { once } from 'node:events';
import 'dotenv/config';
async function main() {
    const base = process.env.CURAAI_TEST_API || 'http://localhost:4000';
    let cookie = '';
    const call = async (path: string, method = 'GET', body?: unknown) => { const r = await fetch(base + '/api/clinic' + path, { method, headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: cookie }, body: body === undefined ? undefined : JSON.stringify(body) }); if (r.headers.get('set-cookie'))
        cookie = r.headers.get('set-cookie')!.split(';')[0]; const p = await r.json() as {
        data: any;
        error?: {
            message: string;
        };
    }; if (!r.ok)
        throw new Error(p.error?.message || 'API failed'); return p.data; };
    await call('/session');
    const draft = await call('/drafts', 'POST', {});
    const ws = new WebSocket(base.replace('http', 'ws') + '/ws/clinic', { headers: { Origin: 'http://localhost:5173', Cookie: cookie } });
    let ready = false;
    let audio = 0;
    let heard = false;
    let done = false;
    await new Promise<void>((resolve, reject) => { const timer = setTimeout(() => { ws.close(); reject(new Error('Live provider timed out; manual booking remains available.')); }, 30000); ws.on('error', reject); ws.on('message', (data, binary) => { if (binary) {
        audio += Buffer.isBuffer(data) ? data.length : data instanceof ArrayBuffer ? data.byteLength : data.reduce((n, b) => n + b.length, 0);
        return;
    } const m = JSON.parse(data.toString()); if (m.type === 'session.ready')
        ws.send(JSON.stringify({ type: 'audio.start', consent: true, draftId: draft.id, format: { sampleRate: 16000, channels: 1, bitDepth: 16, encoding: 'pcm_s16le', samplesPerChunk: 320 } })); if (m.type === 'audio.ready') {
        ready = true;
        ws.send(JSON.stringify({ type: 'clinic.text', text: 'Friday evening, left knee mein pain hai. Please fill my booking draft; do not confirm.' }));
    } if (m.type === 'clinic.draft')
        heard = true; if (m.type === 'clinic.error') {
        clearTimeout(timer);
        ws.close();
        reject(new Error(m.message));
    } if (m.type === 'clinic.turn_complete' && ready && audio > 0 && !done) {
        done = true;
        setTimeout(() => { clearTimeout(timer); ws.close(); resolve(); }, 1500);
    } }); });
    const current = await call(`/drafts/${draft.id}`);
    console.log(JSON.stringify({ provider: 'live Gemini', ready, replyAudioBytes: audio, draftEvent: heard, bodyAreas: current.bodyAreas, exactDate: current.date, appointmentId: current.appointmentId || null, retention: 'no raw audio or full transcript' }));
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });
