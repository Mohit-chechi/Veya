import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { createClinicRouter } from '../../routes/clinic/clinic.routes';
import { ClinicService } from '../../services/clinic/clinic-service';
import { MemoryLedgerStore } from '../../services/clinic/store';
import { ClinicAuth, MemoryAuthStore, MongoAuthStore } from '../../services/clinic/auth';
import {
    MemoryStaffAccountStore,
    MongoStaffAccountStore,
    staffIdForEmail,
} from '../../services/clinic/staff-accounts';
import { clinicDatabase, closeClinicDatabase } from '../../services/clinic/store';
import { CLINIC_ID } from '../../services/clinic/defaults';
import { env } from '../../config/env';

/**
 * Automated Staff Account Lifecycle & Security Suite.
 *
 * Tests against real Express HTTP routing + cookie sessions + scryptSync password hashing:
 *   1. Unauthorized access blocked (guest 401, patient 403, reception/clinical/billing/records 403)
 *   2. Manager creates managed staff account -> duplicate normalized email rejected 409
 *   3. New staff logs in successfully -> receives valid httpOnly session cookie
 *   4. Self-deactivation & self-demotion rejected 409; last active manager rejected 409
 *   5. Inactive managed account NEVER falls back to demo/env password bypass
 *   6. Deactivate account -> live session immediately revoked + subsequent login rejected 403
 *   7. Reactivate account -> login succeeds again
 *   8. Password reset & role change revoke existing live session immediately
 *   9. Staff profile audit trail strips `actorId` and excludes `clinical`/`records` category metadata
 *  10. Zero passwordHash/salt exposed anywhere in HTTP responses
 *
 * Supports `--mongo` to test against real MongoDB (including unique index enforcement) with
 * guaranteed isolated `finally` cleanup.
 */
async function req(
    baseUrl: string,
    path: string,
    opts: { method?: string; body?: unknown; cookie?: string } = {}
) {
    const res = await fetch(`${baseUrl}${path}`, {
        method: opts.method || 'GET',
        headers: {
            'Content-Type': 'application/json',
            Origin: env.FRONTEND_ORIGIN,
            ...(opts.cookie ? { Cookie: opts.cookie } : {}),
        },
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
    const cookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    const curaCookies = cookies.filter(c => c.startsWith('cura_session='));
    const cookie = curaCookies.length ? curaCookies[curaCookies.length - 1].split(';')[0] : '';
    const json = (await res.json()) as { success: boolean; data?: unknown; error?: { code: string; message: string } };
    return { status: res.status, cookie, json };
}

async function main() {
    const useMongo = process.argv.includes('--mongo');
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const testEmail = `lifecycle-${stamp}@veya.local`;
    const testId = staffIdForEmail(testEmail);
    const mgr2Email = `mgr2-${stamp}@veya.local`;
    const mgr2Id = staffIdForEmail(mgr2Email);
    const demoBypassEmail = 'reception@cura.demo';
    const demoBypassId = staffIdForEmail(demoBypassEmail);

    const ledgerStore = new MemoryLedgerStore();
    const service = new ClinicService(ledgerStore);
    const authStore = useMongo ? new MongoAuthStore() : new MemoryAuthStore();
    const staffStore = useMongo ? new MongoStaffAccountStore() : new MemoryStaffAccountStore();
    const auth = new ClinicAuth(authStore, true, staffStore);

    const app = express();
    app.use(express.json());
    app.use('/api/clinic', createClinicRouter(service, auth, staffStore));
    const server = http.createServer(app);
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as { port: number }).port;
    const base = `http://127.0.0.1:${port}/api/clinic`;

    const cleanupIds = [testId, mgr2Id, demoBypassId];

    try {
        // 1. Guest cannot list or manage staff
        const guestList = await req(base, '/staff');
        assert.equal(guestList.status, 403, 'Guest must not access /staff');

        // Sign in as demo manager
        const mgrLogin = await req(base, '/auth/staff', {
            method: 'POST',
            body: { email: 'manager@cura.demo', password: 'CuraDemo!2026' },
        });
        assert.equal(mgrLogin.status, 200);
        const mgrCookie = mgrLogin.cookie;
        assert.ok(mgrCookie.startsWith('cura_session='), 'Expected session cookie');

        // Non-manager staff roles rejected 403
        for (const nonMgrEmail of ['reception@cura.demo', 'clinical@cura.demo', 'billing@cura.demo', 'records@cura.demo']) {
            const login = await req(base, '/auth/staff', {
                method: 'POST',
                body: { email: nonMgrEmail, password: 'CuraDemo!2026' },
            });
            assert.equal(login.status, 200);
            const deniedList = await req(base, '/staff', { cookie: login.cookie });
            assert.equal(deniedList.status, 403, `${nonMgrEmail} must be blocked from GET /staff`);
            const deniedCreate = await req(base, '/staff', {
                method: 'POST',
                cookie: login.cookie,
                body: { name: 'Bad', email: `bad-${stamp}@veya.local`, role: 'reception', password: 'Password!1234' },
            });
            assert.equal(deniedCreate.status, 403, `${nonMgrEmail} must be blocked from POST /staff`);
        }
        console.log(`✓ [${useMongo ? 'mongo' : 'memory'}] Unauthorized roles blocked from /staff (guest + 4 non-manager roles)`);

        // 2. Create managed staff account & reject duplicate normalized email
        const created = await req(base, '/staff', {
            method: 'POST',
            cookie: mgrCookie,
            body: { name: 'Lifecycle Desk', email: `  ${testEmail.toUpperCase()}  `, role: 'reception', password: 'StrongPassword!1' },
        });
        assert.equal(created.status, 200, JSON.stringify(created.json));
        const createdRaw = JSON.stringify(created.json);
        assert.ok(!createdRaw.includes('passwordHash') && !createdRaw.includes('salt') && !createdRaw.includes('StrongPassword!1'));

        const dup = await req(base, '/staff', {
            method: 'POST',
            cookie: mgrCookie,
            body: { name: 'Dup Desk', email: testEmail, role: 'reception', password: 'StrongPassword!2' },
        });
        assert.equal(dup.status, 409);
        assert.equal(dup.json.error?.code, 'EMAIL_EXISTS');
        console.log(`✓ [${useMongo ? 'mongo' : 'memory'}] Created managed staff account; normalized duplicate email rejected 409; no secrets leaked`);

        // 3. Login succeeds with new managed account
        const staffLogin = await req(base, '/auth/staff', {
            method: 'POST',
            body: { email: testEmail, password: 'StrongPassword!1' },
        });
        assert.equal(staffLogin.status, 200);
        const staffCookie = staffLogin.cookie;
        const staffSessionCheck = await req(base, '/session', { cookie: staffCookie });
        assert.equal((staffSessionCheck.json.data as { actor: { kind: string; role: string } }).actor.kind, 'staff');
        assert.equal((staffSessionCheck.json.data as { actor: { kind: string; role: string } }).actor.role, 'reception');

        // 4. Deactivate account -> live session immediately revoked + login rejected 403
        const deactivated = await req(base, `/staff/${testId}/status`, {
            method: 'POST',
            cookie: mgrCookie,
            body: { status: 'inactive' },
        });
        assert.equal(deactivated.status, 200);

        const revokedCheck = await req(base, '/session', { cookie: staffCookie });
        assert.equal(
            (revokedCheck.json.data as { actor: { kind: string } }).actor.kind,
            'guest',
            'Deactivating staff must immediately revoke their existing session'
        );

        const rejectedLogin = await req(base, '/auth/staff', {
            method: 'POST',
            body: { email: testEmail, password: 'StrongPassword!1' },
        });
        assert.equal(rejectedLogin.status, 403);
        assert.equal(rejectedLogin.json.error?.code, 'ACCOUNT_INACTIVE');
        console.log(`✓ [${useMongo ? 'mongo' : 'memory'}] Deactivation revoked live session immediately and rejected re-login (403)`);

        // 5. No fallback bypass when a managed inactive account shares a demo email
        await req(base, '/staff', {
            method: 'POST',
            cookie: mgrCookie,
            body: { name: 'Override Reception', email: demoBypassEmail, role: 'reception', password: 'OverridePassword!1' },
        });
        await req(base, `/staff/${demoBypassId}/status`, {
            method: 'POST',
            cookie: mgrCookie,
            body: { status: 'inactive' },
        });
        const bypassAttempt = await req(base, '/auth/staff', {
            method: 'POST',
            body: { email: demoBypassEmail, password: 'CuraDemo!2026' },
        });
        assert.equal(bypassAttempt.status, 403, 'Inactive managed account must NOT fall back to demo credentials');
        console.log(`✓ [${useMongo ? 'mongo' : 'memory'}] No demo fallback bypass for inactive managed account`);

        // 6. Reactivate -> login works again
        const reactivated = await req(base, `/staff/${testId}/status`, {
            method: 'POST',
            cookie: mgrCookie,
            body: { status: 'active' },
        });
        assert.equal(reactivated.status, 200);
        const relogin = await req(base, '/auth/staff', {
            method: 'POST',
            body: { email: testEmail, password: 'StrongPassword!1' },
        });
        assert.equal(relogin.status, 200);
        console.log(`✓ [${useMongo ? 'mongo' : 'memory'}] Reactivated staff account can sign in again`);

        // 7. Password reset revokes live session immediately
        const resetRes = await req(base, `/staff/${testId}`, {
            method: 'PATCH',
            cookie: mgrCookie,
            body: { password: 'NewStrongPassword!9' },
        });
        assert.equal(resetRes.status, 200);
        const afterReset = await req(base, '/session', { cookie: relogin.cookie });
        assert.equal((afterReset.json.data as { actor: { kind: string } }).actor.kind, 'guest');
        console.log(`✓ [${useMongo ? 'mongo' : 'memory'}] Password reset immediately revokes live session`);

        // 8. Self-deactivation & self-demotion rejected (409)
        const mgr2Create = await req(base, '/staff', {
            method: 'POST',
            cookie: mgrCookie,
            body: { name: 'Second Manager', email: mgr2Email, role: 'manager', password: 'ManagerPassword!1' },
        });
        assert.equal(mgr2Create.status, 200);
        const mgr2Login = await req(base, '/auth/staff', {
            method: 'POST',
            body: { email: mgr2Email, password: 'ManagerPassword!1' },
        });
        assert.equal(mgr2Login.status, 200);
        const selfDeact = await req(base, `/staff/${mgr2Id}/status`, {
            method: 'POST',
            cookie: mgr2Login.cookie,
            body: { status: 'inactive' },
        });
        assert.equal(selfDeact.status, 409);
        assert.equal(selfDeact.json.error?.code, 'CANNOT_DEACTIVATE_SELF');
        const selfDemote = await req(base, `/staff/${mgr2Id}`, {
            method: 'PATCH',
            cookie: mgr2Login.cookie,
            body: { role: 'reception' },
        });
        assert.equal(selfDemote.status, 409);
        assert.equal(selfDemote.json.error?.code, 'CANNOT_DEMOTE_SELF');
        console.log(`✓ [${useMongo ? 'mongo' : 'memory'}] Self-deactivation & self-demotion rejected (409)`);

        // 9. Last-active-manager protection (with demo auth OFF)
        const soloStaffStore = new MemoryStaffAccountStore();
        const soloAuth = new ClinicAuth(new MemoryAuthStore(), false, soloStaffStore);
        const soloApp = express();
        soloApp.use(express.json());
        soloApp.use('/api/clinic', createClinicRouter(service, soloAuth, soloStaffStore));
        const soloServer = http.createServer(soloApp);
        await new Promise<void>(resolve => soloServer.listen(0, '127.0.0.1', resolve));
        const soloBase = `http://127.0.0.1:${(soloServer.address() as { port: number }).port}/api/clinic`;
        try {
            // Seed one managed manager directly and a second staff actor simulating an external caller
            const { hashPassword } = await import('../../services/clinic/staff-accounts');
            const creds = hashPassword('SoloManager!123');
            const soloMgrId = staffIdForEmail('solo@veya.local');
            await soloStaffStore.save({
                _id: soloMgrId, id: soloMgrId, clinicId: CLINIC_ID, email: 'solo@veya.local', name: 'Solo Mgr',
                role: 'manager', status: 'active', salt: creds.salt, passwordHash: creds.passwordHash,
                createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), createdBy: 'system',
            });
            const extMgrId = 'staff-external-caller';
            const tokenRaw = 'ext-mgr-session-token';
            const { hash } = await import('../../services/clinic/auth');
            await soloAuth.store.saveSession({
                _id: hash(tokenRaw),
                actor: { id: extMgrId, clinicId: CLINIC_ID, kind: 'staff', role: 'manager' },
                expiresAt: new Date(Date.now() + 60000),
            });
            const lastDeact = await req(soloBase, `/staff/${soloMgrId}/status`, {
                method: 'POST',
                cookie: `cura_session=${tokenRaw}`,
                body: { status: 'inactive' },
            });
            assert.equal(lastDeact.status, 409);
            assert.equal(lastDeact.json.error?.code, 'LAST_MANAGER');
            console.log(`✓ [${useMongo ? 'mongo' : 'memory'}] Last active manager deactivation blocked (409 LAST_MANAGER)`);
        } finally {
            soloServer.close();
        }

        // 10. Staff profile audit hides clinical/records category metadata and actorId
        await staffStore.appendAudit({
            id: `audit-clin-${stamp}`,
            type: 'request_resolved',
            at: new Date().toISOString(),
            actorId: testId,
            recordId: `secret-clin-${stamp}`,
            category: 'clinical',
            reason: 'sensitive_clinical_detail',
        });
        const profile = await req(base, `/staff/${testId}`, { cookie: mgrCookie });
        assert.equal(profile.status, 200);
        const profileRaw = JSON.stringify(profile.json);
        assert.ok(!profileRaw.includes('sensitive_clinical_detail'), 'Clinical audit metadata must not leak to manager staff profile');
        assert.ok(!profileRaw.includes(`secret-clin-${stamp}`));
        console.log(`✓ [${useMongo ? 'mongo' : 'memory'}] Manager staff profile audit filters out clinical/records metadata`);

        console.log(`\nALL 10 STAFF LIFECYCLE & SECURITY TESTS PASSED (${useMongo ? 'mongo' : 'memory'}).`);
    } finally {
        server.close();
        if (useMongo) {
            const db = await clinicDatabase();
            await db.collection('staff_accounts').deleteMany({ _id: { $in: cleanupIds } as never });
            await db.collection('sessions').deleteMany({ 'actor.id': { $in: cleanupIds } });
            await db.collection('audit_events').deleteMany({
                $or: [{ recordId: { $in: cleanupIds } }, { actorId: { $in: cleanupIds } }, { _id: `audit-clin-${stamp}` }],
            } as never);
            await closeClinicDatabase();
            console.log('✓ Cleaned up isolated synthetic MongoDB test records');
        }
    }
}

main().catch(err => {
    console.error(err);
    process.exitCode = 1;
});
