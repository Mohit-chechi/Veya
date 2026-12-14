import assert from 'node:assert/strict';
import express from 'express';
import cors from 'cors';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createClinicRouter } from '../../routes/clinic/clinic.routes';
import { ClinicAuth, MemoryAuthStore } from '../../services/clinic/auth';
import { ClinicService } from '../../services/clinic/clinic-service';
import { MemoryLedgerStore } from '../../services/clinic/store';
import { env } from '../../config/env';
async function main() {
    const app = express();
    app.use(cors({ origin: env.FRONTEND_ORIGIN, credentials: true }));
    app.use(express.json());
    const store = new MemoryLedgerStore();
    const service = new ClinicService(store);
    app.use('/api/clinic', createClinicRouter(service, new ClinicAuth(new MemoryAuthStore(), true)));
    const server = createServer(app);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const port = (server.address() as {
        port: number;
    }).port;
    const base = `http://127.0.0.1:${port}/api/clinic`;
    let cookie = '';
    const call = async (path: string, method = 'GET', body?: unknown, origin = env.FRONTEND_ORIGIN) => { const res = await fetch(base + path, { method, headers: { Origin: origin, 'Content-Type': 'application/json', Cookie: cookie }, body: body === undefined ? undefined : JSON.stringify(body) }); const set = res.headers.get('set-cookie'); if (set)
        cookie = set.split(';')[0]; return { status: res.status, ...(await res.json()) }; };
    try {
        const session = await call('/session');
        assert.equal(session.data.actor.kind, 'guest');
        const draft = (await call('/drafts', 'POST', {})).data;
        let selected = (await call(`/drafts/${draft.id}`, 'PATCH', { version: draft.version, patch: { concern: 'Fictional note kept across verification' } })).data;
        const code = await call('/auth/code', 'POST', { contact: 'test@example.com' });
        assert.equal(code.status, 200);
        assert.ok(code.data.demoCode);
        assert.equal((await call('/auth/verify', 'POST', { challengeId: code.data.challengeId, code: code.data.demoCode })).status, 200);
        selected = (await call(`/drafts/${draft.id}`)).data;
        assert.equal(selected.concern, 'Fictional note kept across verification');
        assert.equal((await call('/session')).data.actor.kind, 'patient');
        console.log('✓ Code verification and draft handoff through real HTTP');
        assert.equal((await call('/auth/verify', 'POST', { challengeId: code.data.challengeId, code: code.data.demoCode })).status, 400);
        assert.equal((await call('/patients', 'POST', { name: 'Demo Patient' }, 'https://evil.example')).status, 403);
        assert.equal((await call('/config', 'PUT', {}, env.FRONTEND_ORIGIN)).status, 400);
        console.log('✓ Single-use verification and cross-origin rejection');
        const person = await call('/patients', 'POST', { name: 'Demo Patient' });
        assert.equal(person.status, 200);
        assert.equal((await call('/analytics')).status, 403);
        console.log('✓ Verified patient creation and staff-role enforcement');
        const staff = await call('/auth/staff', 'POST', { email: 'reception@cura.demo', password: 'CuraDemo!2026' });
        assert.equal(staff.data.actor.role, 'reception');
        assert.equal((await call('/analytics')).status, 403);
        console.log('✓ Staff sign-in is credentialed, not a client role');
    }
    finally {
        server.close();
    }
    console.log('CuraAI HTTP verification passed.');
}
main().catch(e => { console.error(e); process.exitCode = 1; });
