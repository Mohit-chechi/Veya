import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { CLINIC_ID } from './defaults';
import { hash } from './auth';
import { clinicDatabase } from './store';
import { Actor, ClinicError, Role, WorkflowEvent } from './types';

export type StaffAccountSource = 'managed' | 'env' | 'demo';
export type StaffAccountStatus = 'active' | 'inactive';

export const STAFF_ROLES: Role[] = ['reception', 'clinical', 'billing', 'records', 'manager'];

export const ROLE_PERMISSIONS: Record<Role, string[]> = {
    reception: [
        'View & manage all appointments (check-in, reschedule, cancel, past no-show)',
        'Register walk-in & reception bookings',
        'View & search patients with contact details; grant verified portal access',
        'Handle scheduling requests (public + private notes)',
        'Clinical intake notes are hidden',
    ],
    clinical: [
        'View assigned doctor appointments only',
        'Start & complete assigned consultations',
        'Read patient-approved intake & explicitly shared companion concerns',
        'Handle clinical callback requests for assigned visits',
        'Patient contact details are hidden',
    ],
    billing: [
        'Handle billing, invoice & refund requests (public + private notes)',
        'No access to clinical intake, calendar, or patient directory',
    ],
    records: [
        'Handle medical-record & document-copy requests',
        'List patient names/IDs only (no contact details or visit calendar)',
    ],
    manager: [
        'View all appointments & clinic-wide analytics (clinical intake & contact hidden)',
        'Handle scheduling, billing & complaint requests (no clinical/records queues)',
        'Manage clinic settings, doctors, hours, fees & holidays',
        'Manage staff directory, roles & account activation',
    ],
};

/** Persisted staff record in additive MongoDB `staff_accounts` collection. Never returned with hash/salt! */
export interface StoredStaffAccount {
    _id: string;
    id: string;
    clinicId: string;
    email: string;
    name: string;
    role: Role;
    doctorId?: string;
    status: StaffAccountStatus;
    salt: string;
    passwordHash: string;
    createdAt: string;
    updatedAt: string;
    createdBy: string;
}

/** Safe API projection — guaranteed zero passwordHash/salt fields. */
export interface StaffAccountSummary {
    id: string;
    email: string;
    name: string;
    role: Role;
    doctorId?: string;
    status: StaffAccountStatus;
    source: StaffAccountSource;
    createdAt?: string;
    updatedAt?: string;
    permissions: string[];
}

export interface StaffAccountStore {
    list(clinicId: string): Promise<StoredStaffAccount[]>;
    findByEmail(clinicId: string, email: string): Promise<StoredStaffAccount | null>;
    findById(clinicId: string, id: string): Promise<StoredStaffAccount | null>;
    save(account: StoredStaffAccount): Promise<void>;
    appendAudit(event: WorkflowEvent): Promise<void>;
    listStaffAudit(clinicId: string, staffIds: string[]): Promise<WorkflowEvent[]>;
}

const AUDIT_TTL_MS = 365 * 24 * 60 * 60 * 1000;

export function hashPassword(password: string, salt = randomBytes(16).toString('hex')) {
    return { salt, passwordHash: scryptSync(password, salt, 64).toString('hex') };
}

export function verifyPasswordHash(password: string, salt: string, passwordHash: string): boolean {
    try {
        const derived = scryptSync(password, salt, 64);
        const expected = Buffer.from(passwordHash, 'hex');
        return derived.length === expected.length && timingSafeEqual(derived, expected);
    } catch {
        return false;
    }
}

export function staffIdForEmail(email: string): string {
    return `staff-${hash(email.trim().toLowerCase()).slice(0, 20)}`;
}

export function parseEnvStaffAccounts(): Array<{
    email: string;
    salt: string;
    passwordHash: string;
    role: Role;
    doctorId?: string;
    name?: string;
}> {
    const raw = process.env.CURAAI_STAFF_ACCOUNTS;
    if (!raw || !raw.trim()) return [];
    try {
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed.filter(
            (u): u is { email: string; salt: string; passwordHash: string; role: Role; doctorId?: string; name?: string } =>
                Boolean(
                    u &&
                        typeof u.email === 'string' &&
                        typeof u.salt === 'string' &&
                        typeof u.passwordHash === 'string' &&
                        STAFF_ROLES.includes(u.role)
                )
        );
    } catch {
        console.warn('[SECURITY] CURAAI_STAFF_ACCOUNTS is invalid JSON; ignoring env staff accounts.');
        return [];
    }
}

export function demoStaffAccounts(): StaffAccountSummary[] {
    const items: Array<{ email: string; name: string; role: Role; doctorId?: string }> = [
        { email: 'reception@cura.demo', name: 'Reception Desk (Demo)', role: 'reception' },
        { email: 'clinical@cura.demo', name: 'Dr. Meera Shah (Demo)', role: 'clinical', doctorId: 'dr-meera' },
        { email: 'billing@cura.demo', name: 'Billing Team (Demo)', role: 'billing' },
        { email: 'records@cura.demo', name: 'Records Team (Demo)', role: 'records' },
        { email: 'manager@cura.demo', name: 'Clinic Manager (Demo)', role: 'manager' },
    ];
    return items.map(item => ({
        id: staffIdForEmail(item.email),
        email: item.email,
        name: item.name,
        role: item.role,
        ...(item.doctorId ? { doctorId: item.doctorId } : {}),
        status: 'active' as const,
        source: 'demo' as const,
        permissions: ROLE_PERMISSIONS[item.role],
    }));
}

export function sanitizeStaffAccount(a: StoredStaffAccount): StaffAccountSummary {
    return {
        id: a.id,
        email: a.email,
        name: a.name,
        role: a.role,
        ...(a.doctorId ? { doctorId: a.doctorId } : {}),
        status: a.status,
        source: 'managed',
        createdAt: a.createdAt,
        updatedAt: a.updatedAt,
        permissions: ROLE_PERMISSIONS[a.role],
    };
}

export class MongoStaffAccountStore implements StaffAccountStore {
    private indexed = false;

    private async col() {
        const db = await clinicDatabase();
        const col = db.collection<StoredStaffAccount>('staff_accounts');
        if (!this.indexed) {
            await col.createIndex({ clinicId: 1, email: 1 }, { unique: true, name: 'idx_staff_email_unique' });
            this.indexed = true;
        }
        return col;
    }

    async list(clinicId: string) {
        return (await this.col()).find({ clinicId }).sort({ createdAt: -1 }).toArray();
    }

    async findByEmail(clinicId: string, email: string) {
        return (await this.col()).findOne({ clinicId, email: email.trim().toLowerCase() });
    }

    async findById(clinicId: string, id: string) {
        return (await this.col()).findOne({ clinicId, id });
    }

    async save(account: StoredStaffAccount) {
        const { _id: _ignore, ...doc } = account;
        try {
            await (await this.col()).replaceOne({ _id: account.id }, doc, { upsert: true });
        } catch (err) {
            if ((err as { code?: number }).code === 11000) {
                throw new ClinicError(409, 'EMAIL_EXISTS', 'A managed staff account with this email already exists.');
            }
            throw err;
        }
    }

    async appendAudit(event: WorkflowEvent) {
        const db = await clinicDatabase();
        const atMs = Date.parse(event.at);
        await db.collection<WorkflowEvent & { _id: string; expiresAtDate: Date }>('audit_events').insertOne({
            ...event,
            _id: event.id,
            expiresAtDate: new Date((Number.isFinite(atMs) ? atMs : Date.now()) + AUDIT_TTL_MS),
        });
    }

    async listStaffAudit(_clinicId: string, staffIds: string[]) {
        if (!staffIds.length) return [];
        const db = await clinicDatabase();
        const rows = await db
            .collection<WorkflowEvent & { _id: string; expiresAtDate?: Date }>('audit_events')
            .find({
                $and: [
                    { $or: [{ actorId: { $in: staffIds } }, { recordId: { $in: staffIds } }] },
                    { $or: [{ category: { $exists: false } }, { category: { $in: ['scheduling', 'billing', 'complaint'] } }] },
                ],
            })
            .sort({ at: -1 })
            .limit(40)
            .toArray();
        return rows.map(r => {
            const copy = { ...r };
            delete (copy as { _id?: string })._id;
            delete (copy as { expiresAtDate?: Date }).expiresAtDate;
            delete (copy as { actorId?: string }).actorId;
            return copy as WorkflowEvent;
        });
    }
}

export class MemoryStaffAccountStore implements StaffAccountStore {
    accounts = new Map<string, StoredStaffAccount>();
    events: WorkflowEvent[] = [];

    async list(clinicId: string) {
        return [...this.accounts.values()].filter(a => a.clinicId === clinicId).map(a => structuredClone(a));
    }

    async findByEmail(clinicId: string, email: string) {
        const target = email.trim().toLowerCase();
        const found = [...this.accounts.values()].find(a => a.clinicId === clinicId && a.email === target);
        return found ? structuredClone(found) : null;
    }

    async findById(clinicId: string, id: string) {
        const found = this.accounts.get(id);
        return found && found.clinicId === clinicId ? structuredClone(found) : null;
    }

    async save(account: StoredStaffAccount) {
        this.accounts.set(account.id, structuredClone(account));
    }

    async appendAudit(event: WorkflowEvent) {
        this.events.push(structuredClone(event));
    }

    async listStaffAudit(_clinicId: string, staffIds: string[]) {
        const set = new Set(staffIds);
        return this.events
            .filter(e => set.has(e.actorId) || (e.recordId ? set.has(e.recordId) : false))
            .filter(e => !e.category || ['scheduling', 'billing', 'complaint'].includes(e.category))
            .sort((a, b) => b.at.localeCompare(a.at))
            .slice(0, 40)
            .map(({ actorId: _ignore, ...rest }) => ({ ...rest, actorId: '' }));
    }
}

export const defaultStaffAccountStore: StaffAccountStore = new MongoStaffAccountStore();

export async function listAllStaffSummaries(
    store: StaffAccountStore,
    demoEnabled: boolean
): Promise<StaffAccountSummary[]> {
    const byEmail = new Map<string, StaffAccountSummary>();
    if (demoEnabled) {
        for (const d of demoStaffAccounts()) byEmail.set(d.email, d);
    }
    for (const envAcc of parseEnvStaffAccounts()) {
        const email = envAcc.email.trim().toLowerCase();
        byEmail.set(email, {
            id: staffIdForEmail(email),
            email,
            name: envAcc.name?.trim() || `${envAcc.role[0].toUpperCase()}${envAcc.role.slice(1)} (Configured)`,
            role: envAcc.role,
            ...(envAcc.doctorId ? { doctorId: envAcc.doctorId } : {}),
            status: 'active',
            source: 'env',
            permissions: ROLE_PERMISSIONS[envAcc.role],
        });
    }
    const managed = await store.list(CLINIC_ID);
    for (const m of managed) {
        byEmail.set(m.email, sanitizeStaffAccount(m));
    }
    return [...byEmail.values()].sort((a, b) => a.role.localeCompare(b.role) || a.name.localeCompare(b.name));
}

export function assertCanManageStaff(actor: Actor) {
    if (actor.clinicId !== CLINIC_ID || actor.kind !== 'staff' || actor.role !== 'manager') {
        throw new ClinicError(403, 'FORBIDDEN', 'Only clinic managers can manage staff accounts.');
    }
}
