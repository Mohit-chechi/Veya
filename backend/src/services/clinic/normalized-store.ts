import { type ClientSession, type Collection, type Db } from 'mongodb';
import { CLINIC_ID, DEFAULT_CLINIC } from './defaults';
import {
    Appointment,
    AppointmentStatus,
    BookingDraft,
    ClinicConfig,
    ClinicError,
    ClinicLedger,
    ClinicRequest,
    OperationReceipt,
    Patient,
    WorkflowEvent,
} from './types';
import { clinicDatabase, type LedgerStore } from './store';
import { MongoSlotLockStore, lockId, slotBucketsFor } from './slot-locks';
import { detectReplicaSet } from '../db/mongo-client';
import { getDatabaseConfig } from '../../config/database';
import { logger } from '../../utils/logger';

const ACTIVE_LOCK_STATUSES: AppointmentStatus[] = [
    'confirmed',
    'arrived',
    'in_consultation',
    'completed',
    'no_show',
];
const RECEIPT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const AUDIT_TTL_MS = 365 * 24 * 60 * 60 * 1000;

interface ConfigDoc {
    _id: string;
    version: number;
    config: ClinicConfig;
    updatedAt: string;
    migratedFromLegacyVersion?: number;
}
interface IdDoc<T> {
    _id: string;
    data?: T;
}
type StoredPatient = Patient & { _id: string };
type StoredAppointment = Appointment & { _id: string };
type StoredDraft = BookingDraft & { _id: string; expiresAtDate?: Date };
type StoredRequest = ClinicRequest & { _id: string };
type StoredReceipt = OperationReceipt & { _id: string; expiresAtDate: Date };
type StoredEvent = WorkflowEvent & { _id: string; expiresAtDate: Date };

const receiptId = (r: OperationReceipt) => `${r.actorId}|${r.kind}|${r.key}`;
const isLockActive = (a: Appointment) => ACTIVE_LOCK_STATUSES.includes(a.status);
const stripMongo = <T extends Record<string, unknown>>(doc: T): Omit<T, '_id' | 'expiresAtDate'> => {
    const copy = { ...doc };
    delete copy._id;
    delete copy.expiresAtDate;
    return copy;
};
const changed = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b);

/**
 * Normalized multi-collection MongoDB clinic store (`TD-11`).
 *
 * Replaces the single 8 MiB `calendar` ledger document with 8 indexed collections:
 *   - `clinic_config`, `patients`, `appointments`, `drafts`, `requests`,
 *     `operation_receipts`, `audit_events`, and `slot_locks`.
 *
 * Automatically migrates an existing legacy `calendar` document once without deleting it.
 * Uses multi-document transactions on replica sets and unique-`_id` multi-bucket slot locks
 * with compensating rollback on standalone deployments.
 */
export class NormalizedClinicStore implements LedgerStore {
    readonly normalized = true;
    private initByDb = new Map<string, Promise<void>>();

    private clinicUriKey() {
        return process.env.CURAAI_MONGODB_URI?.trim() || getDatabaseConfig().uri;
    }

    private collections(db: Db) {
        return {
            config: db.collection<ConfigDoc>('clinic_config'),
            patients: db.collection<StoredPatient>('patients'),
            appointments: db.collection<StoredAppointment>('appointments'),
            drafts: db.collection<StoredDraft>('drafts'),
            requests: db.collection<StoredRequest>('requests'),
            receipts: db.collection<StoredReceipt>('operation_receipts'),
            events: db.collection<StoredEvent>('audit_events'),
        };
    }

    private async ensureReady(db: Db): Promise<void> {
        const key = db.databaseName;
        let promise = this.initByDb.get(key);
        if (!promise) {
            promise = this.initialize(db).catch(err => {
                this.initByDb.delete(key);
                throw err;
            });
            this.initByDb.set(key, promise);
        }
        await promise;
    }

    private async initialize(db: Db): Promise<void> {
        const cols = this.collections(db);
        // Ensure indexes (idempotent) + TTL indexes on drafts, receipts, audit_events
        await Promise.all([
            cols.patients.createIndex({ clinicId: 1, grantActorIds: 1 }, { name: 'idx_patients_grants' }),
            cols.appointments.createIndex({ reference: 1 }, { unique: true, name: 'idx_appointments_ref_unique' }),
            cols.appointments.createIndex(
                { clinicId: 1, doctorId: 1, date: 1, status: 1 },
                { name: 'idx_appointments_calendar' }
            ),
            cols.appointments.createIndex({ clinicId: 1, patientId: 1, start: 1 }, { name: 'idx_appointments_patient' }),
            cols.drafts.createIndex({ clinicId: 1, ownerId: 1 }, { name: 'idx_drafts_owner' }),
            cols.drafts.createIndex({ expiresAtDate: 1 }, { expireAfterSeconds: 0, name: 'idx_drafts_ttl' }),
            cols.requests.createIndex({ reference: 1 }, { unique: true, name: 'idx_requests_ref_unique' }),
            cols.requests.createIndex(
                { clinicId: 1, category: 1, status: 1, createdAt: -1 },
                { name: 'idx_requests_queue' }
            ),
            cols.requests.createIndex({ clinicId: 1, patientId: 1 }, { name: 'idx_requests_patient' }),
            cols.receipts.createIndex({ expiresAtDate: 1 }, { expireAfterSeconds: 0, name: 'idx_receipts_ttl' }),
            cols.events.createIndex({ at: -1, type: 1 }, { name: 'idx_events_time_type' }),
            cols.events.createIndex({ category: 1, at: -1 }, { name: 'idx_events_category' }),
            cols.events.createIndex({ doctorId: 1, at: -1 }, { name: 'idx_events_doctor' }),
            cols.events.createIndex({ expiresAtDate: 1 }, { expireAfterSeconds: 0, name: 'idx_events_ttl' }),
        ]);

        const existing = await cols.config.findOne({ _id: CLINIC_ID });
        if (existing) return;

        // One-time safe migration from legacy single-doc `calendar` collection (never deletes `calendar`)
        const legacy = await db.collection<ClinicLedger>('calendar').findOne({ _id: CLINIC_ID });
        const nowIso = new Date().toISOString();
        const lockStore = new MongoSlotLockStore(db);

        if (legacy) {
            logger.info(
                { dbName: db.databaseName, legacyVersion: legacy.version },
                'Migrating legacy single-document clinic ledger to normalized collections (backup preserved in calendar)'
            );
            await this.seedCollections(cols, legacy);
            for (const appt of legacy.appointments.filter(isLockActive)) {
                try {
                    await lockStore.acquire(appt.clinicId, appt.doctorId, appt.id, appt.start, appt.end);
                } catch (err) {
                    if (err instanceof ClinicError && err.code === 'SLOT_UNAVAILABLE') {
                        logger.warn({ appointmentId: appt.id }, 'Skipped duplicate legacy slot lock during migration');
                    } else if (err instanceof ClinicError && err.code === 'INVALID_ALIGNMENT') {
                        logger.warn({ appointmentId: appt.id }, 'Skipped unaligned legacy slot lock during migration');
                    } else {
                        throw err;
                    }
                }
            }
            try {
                await cols.config.insertOne({
                    _id: CLINIC_ID,
                    version: legacy.version,
                    config: legacy.config,
                    updatedAt: nowIso,
                    migratedFromLegacyVersion: legacy.version,
                });
            } catch (e) {
                if ((e as { code?: number }).code !== 11000) throw e;
            }
            return;
        }

        try {
            await cols.config.insertOne({
                _id: CLINIC_ID,
                version: 0,
                config: structuredClone(DEFAULT_CLINIC),
                updatedAt: nowIso,
            });
        } catch (e) {
            if ((e as { code?: number }).code !== 11000) throw e;
        }
    }

    private async seedCollections(cols: ReturnType<NormalizedClinicStore['collections']>, legacy: ClinicLedger) {
        if (legacy.patients.length) {
            await cols.patients.bulkWrite(
                legacy.patients.map(p => ({
                    replaceOne: { filter: { _id: p.id }, replacement: { ...p, _id: p.id }, upsert: true },
                }))
            );
        }
        if (legacy.appointments.length) {
            await cols.appointments.bulkWrite(
                legacy.appointments.map(a => ({
                    replaceOne: { filter: { _id: a.id }, replacement: { ...a, _id: a.id }, upsert: true },
                }))
            );
        }
        if (legacy.drafts.length) {
            await cols.drafts.bulkWrite(
                legacy.drafts.map(d => ({
                    replaceOne: { filter: { _id: d.id }, replacement: toStoredDraft(d), upsert: true },
                }))
            );
        }
        if (legacy.requests.length) {
            await cols.requests.bulkWrite(
                legacy.requests.map(r => ({
                    replaceOne: { filter: { _id: r.id }, replacement: { ...r, _id: r.id }, upsert: true },
                }))
            );
        }
        if (legacy.receipts.length) {
            await cols.receipts.bulkWrite(
                legacy.receipts.map(r => ({
                    replaceOne: { filter: { _id: receiptId(r) }, replacement: toStoredReceipt(r), upsert: true },
                }))
            );
        }
        if (legacy.events.length) {
            await cols.events.bulkWrite(
                legacy.events.map(e => ({
                    replaceOne: { filter: { _id: e.id }, replacement: toStoredEvent(e), upsert: true },
                }))
            );
        }
    }

    /** Append-only audit event writer — avoids bumping `clinic_config.version` on read audits. */
    async appendAuditEvent(event: WorkflowEvent): Promise<void> {
        const db = await clinicDatabase();
        await this.ensureReady(db);
        const cols = this.collections(db);
        await cols.events.insertOne(toStoredEvent(event));
    }

    async read(): Promise<ClinicLedger> {
        const db = await clinicDatabase();
        await this.ensureReady(db);
        const cols = this.collections(db);

        const [cfg, patients, appointments, drafts, requests, receipts, events] = await Promise.all([
            cols.config.findOne({ _id: CLINIC_ID }),
            cols.patients.find({ clinicId: CLINIC_ID }).toArray(),
            cols.appointments.find({ clinicId: CLINIC_ID }).toArray(),
            cols.drafts.find({ clinicId: CLINIC_ID }).toArray(),
            cols.requests.find({ clinicId: CLINIC_ID }).toArray(),
            cols.receipts.find({}).toArray(),
            cols.events.find({}).sort({ at: 1 }).toArray(),
        ]);

        const configDoc = cfg ?? {
            _id: CLINIC_ID,
            version: 0,
            config: structuredClone(DEFAULT_CLINIC),
            updatedAt: new Date().toISOString(),
        };

        return {
            _id: CLINIC_ID,
            version: configDoc.version,
            config: configDoc.config,
            patients: patients.map(stripMongo) as Patient[],
            appointments: appointments.map(stripMongo) as Appointment[],
            drafts: drafts.map(stripMongo) as BookingDraft[],
            requests: requests.map(stripMongo) as ClinicRequest[],
            receipts: receipts.map(stripMongo) as OperationReceipt[],
            events: events.map(stripMongo) as WorkflowEvent[],
        };
    }

    async compareAndSet(version: number, next: ClinicLedger, prev?: ClinicLedger): Promise<boolean> {
        const db = await clinicDatabase();
        await this.ensureReady(db);
        const baseline = prev ?? (await this.read());
        if (baseline.version !== version) return false;

        const isReplica = await detectReplicaSet(db, this.clinicUriKey());
        if (isReplica) {
            const client = db.client;
            const session = client.startSession();
            try {
                let committed = false;
                await session.withTransaction(async () => {
                    committed = await this.applyDiff(db, version, baseline, next, session);
                    if (!committed) throw new AbortCasSignal();
                });
                return committed;
            } catch (err) {
                if (err instanceof AbortCasSignal) return false;
                if (err instanceof ClinicError && err.code === 'SLOT_UNAVAILABLE') return false;
                throw err;
            } finally {
                await session.endSession();
            }
        }

        return this.applyDiff(db, version, baseline, next);
    }

    private async applyDiff(
        db: Db,
        version: number,
        prev: ClinicLedger,
        next: ClinicLedger,
        session?: ClientSession
    ): Promise<boolean> {
        const cols = this.collections(db);
        const lockStore = new MongoSlotLockStore(db);
        const prevAppts = new Map(prev.appointments.map(a => [a.id, a]));
        const nextAppts = new Map(next.appointments.map(a => [a.id, a]));

        const toAcquire: Appointment[] = [];
        const toSwap: Array<{ old: Appointment; next: Appointment }> = [];
        const toRelease: Appointment[] = [];

        for (const a of next.appointments) {
            const old = prevAppts.get(a.id);
            if (!old && isLockActive(a)) {
                toAcquire.push(a);
            } else if (old && isLockActive(old) && isLockActive(a) && (old.doctorId !== a.doctorId || old.start !== a.start || old.end !== a.end)) {
                toSwap.push({ old, next: a });
            } else if (old && isLockActive(old) && !isLockActive(a)) {
                toRelease.push(a);
            }
        }
        for (const old of prev.appointments) {
            if (!nextAppts.has(old.id) && isLockActive(old)) {
                toRelease.push(old);
            }
        }

        // On standalone MongoDB, acquire/swap slot locks BEFORE CAS so unique `_id` blocks double-booking cleanly.
        const acquired: Appointment[] = [];
        const swapped: Array<{ old: Appointment; next: Appointment }> = [];
        try {
            if (!session) {
                for (const a of toAcquire) {
                    await lockStore.acquire(a.clinicId, a.doctorId, a.id, a.start, a.end);
                    acquired.push(a);
                }
                for (const pair of toSwap) {
                    await lockStore.swap(
                        pair.next.clinicId,
                        pair.next.id,
                        pair.old.doctorId,
                        pair.old.start,
                        pair.old.end,
                        pair.next.doctorId,
                        pair.next.start,
                        pair.next.end
                    );
                    swapped.push(pair);
                }
            }
        } catch (err) {
            await this.rollbackLocks(lockStore, acquired, swapped);
            if (err instanceof ClinicError && err.code === 'SLOT_UNAVAILABLE') {
                return false;
            }
            throw err;
        }

        // CAS on `clinic_config.version`
        const cas = await cols.config.updateOne(
            { _id: CLINIC_ID, version },
            { $set: { version: next.version, config: next.config, updatedAt: new Date().toISOString() } },
            session ? { session } : undefined
        );
        if (cas.matchedCount !== 1) {
            if (!session) await this.rollbackLocks(lockStore, acquired, swapped);
            return false;
        }

        // On replica sets, apply slot lock mutations inside the active transaction after CAS succeeds.
        if (session) {
            const locksCol = db.collection<IdDoc<never> & Record<string, unknown>>('slot_locks');
            for (const a of toAcquire) {
                const nowIso = new Date().toISOString();
                for (const bucketStart of slotBucketsFor(a.start, a.end)) {
                    await locksCol.insertOne(
                        { _id: lockId(a.clinicId, a.doctorId, bucketStart), clinicId: a.clinicId, doctorId: a.doctorId, bucketStart, appointmentId: a.id, createdAt: nowIso },
                        { session }
                    );
                }
            }
            for (const pair of toSwap) {
                await locksCol.deleteMany({ clinicId: pair.old.clinicId, appointmentId: pair.old.id }, { session });
                const nowIso = new Date().toISOString();
                for (const bucketStart of slotBucketsFor(pair.next.start, pair.next.end)) {
                    await locksCol.insertOne(
                        { _id: lockId(pair.next.clinicId, pair.next.doctorId, bucketStart), clinicId: pair.next.clinicId, doctorId: pair.next.doctorId, bucketStart, appointmentId: pair.next.id, createdAt: nowIso },
                        { session }
                    );
                }
            }
            for (const a of toRelease) {
                await locksCol.deleteMany({ clinicId: a.clinicId, appointmentId: a.id }, { session });
            }
        }

        // Diff-sync each entity collection
        await Promise.all([
            syncCollection(cols.patients, prev.patients, next.patients, p => p.id, p => ({ ...p, _id: p.id }), session),
            syncCollection(cols.appointments, prev.appointments, next.appointments, a => a.id, a => ({ ...a, _id: a.id }), session),
            syncCollection(cols.drafts, prev.drafts, next.drafts, d => d.id, toStoredDraft, session),
            syncCollection(cols.requests, prev.requests, next.requests, r => r.id, r => ({ ...r, _id: r.id }), session),
            syncAppendOnly(cols.receipts, prev.receipts, next.receipts, receiptId, toStoredReceipt, session),
            syncAppendOnly(cols.events, prev.events, next.events, e => e.id, toStoredEvent, session),
        ]);

        // Release cancelled/removed appointment locks AFTER commit on standalone MongoDB
        if (!session) {
            for (const a of toRelease) {
                await lockStore.release(a.clinicId, a.id);
            }
        }
        return true;
    }

    private async rollbackLocks(
        lockStore: MongoSlotLockStore,
        acquired: Appointment[],
        swapped: Array<{ old: Appointment; next: Appointment }>
    ) {
        for (const a of acquired) {
            await lockStore.release(a.clinicId, a.id).catch(() => {});
        }
        for (const pair of swapped) {
            await lockStore
                .swap(
                    pair.old.clinicId,
                    pair.old.id,
                    pair.next.doctorId,
                    pair.next.start,
                    pair.next.end,
                    pair.old.doctorId,
                    pair.old.start,
                    pair.old.end
                )
                .catch(() => {});
        }
    }
}

class AbortCasSignal extends Error {}

function toStoredDraft(d: BookingDraft): StoredDraft {
    const doc: StoredDraft = { ...d, _id: d.id };
    if (!d.appointmentId) {
        const exp = Date.parse(d.expiresAt);
        if (Number.isFinite(exp)) doc.expiresAtDate = new Date(exp);
    }
    return doc;
}

function toStoredReceipt(r: OperationReceipt): StoredReceipt {
    const atMs = Date.parse(r.at);
    return { ...r, _id: receiptId(r), expiresAtDate: new Date((Number.isFinite(atMs) ? atMs : Date.now()) + RECEIPT_TTL_MS) };
}

function toStoredEvent(e: WorkflowEvent): StoredEvent {
    const atMs = Date.parse(e.at);
    return { ...e, _id: e.id, expiresAtDate: new Date((Number.isFinite(atMs) ? atMs : Date.now()) + AUDIT_TTL_MS) };
}

async function syncCollection<T, D extends { _id: string }>(
    col: Collection<D>,
    prevList: T[],
    nextList: T[],
    idOf: (item: T) => string,
    toDoc: (item: T) => D,
    session?: ClientSession
) {
    const prevMap = new Map(prevList.map(item => [idOf(item), item]));
    const nextIds = new Set<string>();
    const ops: Array<
        | { replaceOne: { filter: { _id: string }; replacement: D; upsert: true } }
        | { deleteOne: { filter: { _id: string } } }
    > = [];

    for (const item of nextList) {
        const id = idOf(item);
        nextIds.add(id);
        const old = prevMap.get(id);
        if (!old || changed(old, item)) {
            ops.push({ replaceOne: { filter: { _id: id }, replacement: toDoc(item), upsert: true } });
        }
    }
    for (const oldId of prevMap.keys()) {
        if (!nextIds.has(oldId)) {
            ops.push({ deleteOne: { filter: { _id: oldId } } });
        }
    }
    if (ops.length) {
        await col.bulkWrite(ops as never, session ? { session } : undefined);
    }
}

async function syncAppendOnly<T, D extends { _id: string }>(
    col: Collection<D>,
    prevList: T[],
    nextList: T[],
    idOf: (item: T) => string,
    toDoc: (item: T) => D,
    session?: ClientSession
) {
    const prevIds = new Set(prevList.map(idOf));
    const fresh = nextList.filter(item => !prevIds.has(idOf(item)));
    if (fresh.length) {
        await col.bulkWrite(
            fresh.map(item => ({
                replaceOne: { filter: { _id: idOf(item) }, replacement: toDoc(item), upsert: true },
            })) as never,
            session ? { session } : undefined
        );
    }
}
