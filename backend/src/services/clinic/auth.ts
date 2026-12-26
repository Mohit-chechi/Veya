import { createHash, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto';
import { Request, Response } from 'express';
import { Actor, ClinicError, Role } from './types';
import { clinicDatabase } from './store';
import { CLINIC_ID } from './defaults';
import {
    defaultStaffAccountStore,
    parseEnvStaffAccounts,
    type StaffAccountStore,
    verifyPasswordHash,
} from './staff-accounts';
export const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const COOKIE = 'cura_session';
interface Session {
    _id: string;
    actor: Actor;
    expiresAt: Date;
}
interface Challenge {
    _id: string;
    sessionId: string;
    contact: string;
    codeHash: string;
    expiresAt: Date;
    attempts: number;
    used: boolean;
}
export interface AuthStore {
    session(tokenHash: string): Promise<Session | null>;
    saveSession(s: Session): Promise<void>;
    deleteSession(id: string): Promise<void>;
    deleteSessionsByActor(actorId: string): Promise<number>;
    challenge(id: string): Promise<Challenge | null>;
    saveChallenge(c: Challenge): Promise<void>;
    consumeChallenge(id: string, codeHash: string): Promise<boolean>;
}
export class MongoAuthStore implements AuthStore {
    private sessionIndexReady: Promise<unknown> | null = null;
    private challengeIndexReady: Promise<unknown> | null = null;
    private async ensureSessionIndex() {
        if (!this.sessionIndexReady) {
            this.sessionIndexReady = clinicDatabase()
                .then(db => db.collection<Session>('sessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }))
                .catch(err => { this.sessionIndexReady = null; throw err; });
        }
        await this.sessionIndexReady;
    }
    private async ensureChallengeIndex() {
        if (!this.challengeIndexReady) {
            this.challengeIndexReady = clinicDatabase()
                .then(db => db.collection<Challenge>('challenges').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }))
                .catch(err => { this.challengeIndexReady = null; throw err; });
        }
        await this.challengeIndexReady;
    }
    async session(id: string) { return (await clinicDatabase()).collection<Session>('sessions').findOne({ _id: id, expiresAt: { $gt: new Date() } }); }
    async saveSession(s: Session) { await this.ensureSessionIndex(); const c = (await clinicDatabase()).collection<Session>('sessions'); await c.replaceOne({ _id: s._id }, s, { upsert: true }); }
    async deleteSession(id: string) { await (await clinicDatabase()).collection<Session>('sessions').deleteOne({ _id: id }); }
    async deleteSessionsByActor(actorId: string) { const res = await (await clinicDatabase()).collection<Session>('sessions').deleteMany({ 'actor.id': actorId }); return res.deletedCount; }
    async challenge(id: string) { return (await clinicDatabase()).collection<Challenge>('challenges').findOne({ _id: id }); }
    async saveChallenge(c: Challenge) { await this.ensureChallengeIndex(); const collection = (await clinicDatabase()).collection<Challenge>('challenges'); await collection.insertOne(c); }
    async consumeChallenge(id: string, codeHash: string) { const c = (await clinicDatabase()).collection<Challenge>('challenges'); const good = await c.updateOne({ _id: id, used: false, attempts: { $lt: 5 }, expiresAt: { $gt: new Date() }, codeHash }, { $set: { used: true } }); if (!good.matchedCount)
        await c.updateOne({ _id: id, used: false }, { $inc: { attempts: 1 } }); return good.matchedCount === 1; }
}
export class MemoryAuthStore implements AuthStore {
    sessions = new Map<string, Session>();
    challenges = new Map<string, Challenge>();
    async session(id: string) { const s = this.sessions.get(id); return s && s.expiresAt > new Date() ? structuredClone(s) : null; }
    async saveSession(s: Session) { this.sessions.set(s._id, structuredClone(s)); }
    async deleteSession(id: string) { this.sessions.delete(id); }
    async deleteSessionsByActor(actorId: string) { let n = 0; for (const [k, v] of this.sessions) { if (v.actor.id === actorId) { this.sessions.delete(k); n++; } } return n; }
    async challenge(id: string) { return this.challenges.get(id) ?? null; }
    async saveChallenge(c: Challenge) { this.challenges.set(c._id, c); }
    async consumeChallenge(id: string, codeHash: string) { const c = this.challenges.get(id); if (!c || c.used || c.expiresAt <= new Date() || c.attempts >= 5)
        return false; c.attempts++; if (c.codeHash !== codeHash)
        return false; c.used = true; return true; }
}
export function cookieToken(req: Pick<Request, 'headers'>) { return req.headers.cookie?.split(';').map(s => s.trim()).find(s => s.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) || ''; }
function isDemoAuthAllowed() {
    if (process.env.NODE_ENV === 'production' || process.env.CURAAI_DEMO_AUTH === 'false')
        return false;
    const origin = process.env.FRONTEND_ORIGIN || '';
    if (process.env.NODE_ENV !== 'test' && /^https:\/\/(?!localhost(?::|\/|$)|127\.0\.0\.1(?::|\/|$))/i.test(origin))
        return false;
    return true;
}
export class ClinicAuth {
    constructor(
        public store: AuthStore = new MongoAuthStore(),
        public demo = isDemoAuthAllowed(),
        public staffStore?: StaffAccountStore
    ) {
        if (this.demo && !['development', 'test', undefined, ''].includes(process.env.NODE_ENV)) {
            console.warn('[SECURITY] CURAAI_DEMO_AUTH is enabled outside development/test. Set NODE_ENV=production before deployment.');
        }
    }
    async resolve(req: Pick<Request, 'headers'>): Promise<Actor | null> {
        const token = cookieToken(req);
        if (!token) return null;
        return (await this.store.session(hash(token)))?.actor ?? null;
    }
    async ensureWithToken(req: Request, res: Response): Promise<{ actor: Actor; token: string }> {
        const existingToken = cookieToken(req);
        if (existingToken) {
            const existing = (await this.store.session(hash(existingToken)))?.actor ?? null;
            if (existing) return { actor: existing, token: existingToken };
        }
        const token = randomBytes(32).toString('hex');
        const actor: Actor = { id: randomBytes(16).toString('hex'), clinicId: CLINIC_ID, kind: 'guest' };
        await this.store.saveSession({ _id: hash(token), actor, expiresAt: new Date(Date.now() + 86400000) });
        this.setCookie(res, token);
        return { actor, token };
    }
    async ensure(req: Request, res: Response): Promise<Actor> {
        return (await this.ensureWithToken(req, res)).actor;
    }
    private setCookie(res: Response, token: string) { res.cookie(COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 86400000 }); }
    async startChallenge(req: Request, res: Response, contact: string) {
        const { token } = await this.ensureWithToken(req, res);
        const sessionId = hash(token);
        const code = String(randomInt(100000, 1000000));
        const id = randomBytes(16).toString('hex');
        const normalized = contact.trim().toLowerCase();
        if (!this.demo && !process.env.CURAAI_VERIFY_DELIVERY_URL)
            throw new ClinicError(503, 'VERIFICATION_UNAVAILABLE', 'Contact verification is not configured. Please contact reception.');
        await this.store.saveChallenge({ _id: id, sessionId, contact: normalized, codeHash: hash(`${id}:${code}`), expiresAt: new Date(Date.now() + 600000), attempts: 0, used: false });
        if (!this.demo) {
            const response = await fetch(process.env.CURAAI_VERIFY_DELIVERY_URL!, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.CURAAI_VERIFY_DELIVERY_SECRET || ''}` }, body: JSON.stringify({ contact: normalized, code, expiresInSeconds: 600 }), signal: AbortSignal.timeout(8000) });
            if (!response.ok)
                throw new ClinicError(503, 'DELIVERY_FAILED', 'The verification code could not be delivered. Please retry or contact reception.');
        }
        return { challengeId: id, expiresInSeconds: 600, demo: this.demo, ...(this.demo ? { demoCode: code } : {}) };
    }
    async verify(req: Request, res: Response, id: string, code: string) { const challenge = await this.store.challenge(id); const token = cookieToken(req); const sessionId = token ? hash(token) : ''; if (!sessionId || !challenge || challenge.sessionId !== sessionId || !(await this.store.consumeChallenge(id, hash(`${id}:${code}`))))
        throw new ClinicError(400, 'INVALID_CODE', 'That code is incorrect, expired, or already used. Request a new code.'); const current = await this.store.session(sessionId); if (!current)
        throw new ClinicError(401, 'SESSION_EXPIRED', 'Please start verification again.'); const actor: Actor = { id: `patient-${hash(`${CLINIC_ID}:${challenge.contact}`).slice(0, 24)}`, clinicId: CLINIC_ID, kind: 'patient', contact: challenge.contact }; const newToken = randomBytes(32).toString('hex'); await this.store.saveSession({ _id: hash(newToken), actor, expiresAt: new Date(Date.now() + 86400000) }); await this.store.deleteSession(sessionId); this.setCookie(res, newToken); return { actor, previousOwnerId: current.actor.id }; }
    async signIn(req: Request, res: Response, email: string, password: string) {
        const normalizedEmail = email.trim().toLowerCase();
        const local = normalizedEmail.split('@')[0];
        const roles: Role[] = ['reception', 'clinical', 'billing', 'records', 'manager'];
        let role: Role | undefined;
        let doctorId: string | undefined;

        // 1. Check managed MongoDB staff_accounts first (an inactive managed record blocks sign-in explicitly)
        if (this.staffStore) {
            const managed = await this.staffStore.findByEmail(CLINIC_ID, normalizedEmail);
            if (managed) {
                if (managed.status !== 'active') {
                    throw new ClinicError(403, 'ACCOUNT_INACTIVE', 'This staff account is deactivated. Contact a clinic manager.');
                }
                if (verifyPasswordHash(password, managed.salt, managed.passwordHash)) {
                    role = managed.role;
                    doctorId = managed.doctorId;
                } else {
                    throw new ClinicError(401, 'INVALID_LOGIN', 'Check your staff email and password.');
                }
            }
        }

        // 2. Fallback to safe env-configured CURAAI_STAFF_ACCOUNTS
        if (!role) {
            const users = parseEnvStaffAccounts();
            const user = users.find(u => u.email.trim().toLowerCase() === normalizedEmail);
            if (user && roles.includes(user.role)) {
                const derived = scryptSync(password, user.salt, 64);
                const expected = Buffer.from(user.passwordHash, 'hex');
                if (derived.length === expected.length && timingSafeEqual(derived, expected)) {
                    role = user.role;
                    doctorId = user.doctorId;
                }
            }
        }

        // 3. Fallback to development/test demo accounts
        if (!role && this.demo && roles.includes(local as Role) && normalizedEmail.endsWith('@cura.demo') && password === 'CuraDemo!2026') {
            role = local as Role;
            doctorId = role === 'clinical' ? 'dr-meera' : undefined;
        }

        if (!role)
            throw new ClinicError(401, 'INVALID_LOGIN', 'Check your staff email and password.');

        // Rotate session token cleanly to prevent session fixation
        const oldToken = cookieToken(req);
        if (oldToken) {
            await this.store.deleteSession(hash(oldToken)).catch(() => {});
        }
        const token = randomBytes(32).toString('hex');
        const actor: Actor = { id: `staff-${hash(normalizedEmail).slice(0, 20)}`, clinicId: CLINIC_ID, kind: 'staff', role, doctorId };
        await this.store.saveSession({ _id: hash(token), actor, expiresAt: new Date(Date.now() + 28800000) });
        this.setCookie(res, token);
        return actor;
    }
    async signOut(req: Request, res: Response) {
        const token = cookieToken(req);
        if (token) await this.store.deleteSession(hash(token));
        res.clearCookie(COOKIE, { path: '/' });
    }
}
export const clinicAuth = new ClinicAuth(new MongoAuthStore(), isDemoAuthAllowed(), defaultStaffAccountStore);
