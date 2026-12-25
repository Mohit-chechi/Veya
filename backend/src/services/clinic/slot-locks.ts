import { type Collection, type Db } from 'mongodb';
import { ClinicError } from './types';

export const SLOT_BUCKET_MS = 15 * 60 * 1000;

export interface SlotLockDocument {
    _id: string; // `${clinicId}|${doctorId}|${bucketIso}`
    clinicId: string;
    doctorId: string;
    bucketStart: string;
    appointmentId: string;
    createdAt: string;
}

/**
 * Returns every consecutive 15-minute bucket ISO timestamp covering [startIso, endIso).
 * Example: a 30-minute visit from 10:00 to 10:30 reserves TWO buckets: [10:00, 10:15].
 * Partial/overlapping bookings are therefore impossible at the unique-index level.
 */
export function slotBucketsFor(startIso: string, endIso: string): string[] {
    const start = Date.parse(startIso);
    const end = Date.parse(endIso);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
        throw new ClinicError(400, 'INVALID_INTERVAL', 'Appointment end must follow start.');
    }
    if (start % SLOT_BUCKET_MS !== 0 || end % SLOT_BUCKET_MS !== 0) {
        throw new ClinicError(400, 'INVALID_ALIGNMENT', 'Appointments must align to 15-minute boundaries.');
    }
    const buckets: string[] = [];
    for (let cursor = start; cursor < end; cursor += SLOT_BUCKET_MS) {
        buckets.push(new Date(cursor).toISOString());
    }
    return buckets;
}

export function lockId(clinicId: string, doctorId: string, bucketStart: string): string {
    return `${clinicId}|${doctorId}|${bucketStart}`;
}

export interface SlotLockStore {
    acquire(clinicId: string, doctorId: string, appointmentId: string, startIso: string, endIso: string): Promise<string[]>;
    release(clinicId: string, appointmentId: string): Promise<number>;
    swap(
        clinicId: string,
        appointmentId: string,
        oldDoctorId: string,
        oldStartIso: string,
        oldEndIso: string,
        newDoctorId: string,
        newStartIso: string,
        newEndIso: string
    ): Promise<string[]>;
}

/** Standalone- and replica-set-safe slot lock store backed by unique `_id` bucket documents. */
export class MongoSlotLockStore implements SlotLockStore {
    private indexReady = false;
    constructor(private db: Db) {}

    private async collection(): Promise<Collection<SlotLockDocument>> {
        const col = this.db.collection<SlotLockDocument>('slot_locks');
        if (!this.indexReady) {
            await col.createIndex({ clinicId: 1, appointmentId: 1 }, { name: 'idx_slot_locks_appt' });
            this.indexReady = true;
        }
        return col;
    }

    async acquire(clinicId: string, doctorId: string, appointmentId: string, startIso: string, endIso: string) {
        const col = await this.collection();
        const buckets = slotBucketsFor(startIso, endIso);
        const now = new Date().toISOString();
        const inserted: string[] = [];
        try {
            for (const bucketStart of buckets) {
                const _id = lockId(clinicId, doctorId, bucketStart);
                await col.insertOne({ _id, clinicId, doctorId, bucketStart, appointmentId, createdAt: now });
                inserted.push(_id);
            }
            return inserted;
        } catch (err) {
            if (inserted.length) {
                await col.deleteMany({ _id: { $in: inserted }, appointmentId });
            }
            if ((err as { code?: number }).code === 11000) {
                throw new ClinicError(
                    409,
                    'SLOT_UNAVAILABLE',
                    'Another appointment overlaps this time. Nothing was booked; choose a refreshed slot.'
                );
            }
            throw err;
        }
    }

    async release(clinicId: string, appointmentId: string) {
        const col = await this.collection();
        const res = await col.deleteMany({ clinicId, appointmentId });
        return res.deletedCount;
    }

    async swap(
        clinicId: string,
        appointmentId: string,
        oldDoctorId: string,
        oldStartIso: string,
        oldEndIso: string,
        newDoctorId: string,
        newStartIso: string,
        newEndIso: string
    ) {
        const col = await this.collection();
        const oldIds = new Set(slotBucketsFor(oldStartIso, oldEndIso).map(b => lockId(clinicId, oldDoctorId, b)));
        const newBuckets = slotBucketsFor(newStartIso, newEndIso);
        const newIds = newBuckets.map(b => lockId(clinicId, newDoctorId, b));
        const toAcquire = newBuckets.filter(b => !oldIds.has(lockId(clinicId, newDoctorId, b)));
        const toRelease = [...oldIds].filter(id => !newIds.includes(id));

        const now = new Date().toISOString();
        const inserted: string[] = [];
        try {
            // Acquire ONLY non-overlapping target buckets first so original appointment stays locked on failure!
            for (const bucketStart of toAcquire) {
                const _id = lockId(clinicId, newDoctorId, bucketStart);
                await col.insertOne({ _id, clinicId, doctorId: newDoctorId, bucketStart, appointmentId, createdAt: now });
                inserted.push(_id);
            }
        } catch (err) {
            if (inserted.length) {
                await col.deleteMany({ _id: { $in: inserted }, appointmentId });
            }
            if ((err as { code?: number }).code === 11000) {
                throw new ClinicError(
                    409,
                    'SLOT_UNAVAILABLE',
                    'The proposed slot overlaps another booking. Your original appointment is unchanged.'
                );
            }
            throw err;
        }

        if (toRelease.length) {
            await col.deleteMany({ _id: { $in: toRelease }, clinicId, appointmentId });
        }
        return newIds;
    }
}

/** In-memory reference implementation for fast deterministic unit/race testing. */
export class MemorySlotLockStore implements SlotLockStore {
    locks = new Map<string, SlotLockDocument>();

    async acquire(clinicId: string, doctorId: string, appointmentId: string, startIso: string, endIso: string) {
        const buckets = slotBucketsFor(startIso, endIso);
        const ids = buckets.map(b => lockId(clinicId, doctorId, b));
        for (const id of ids) {
            if (this.locks.has(id)) {
                throw new ClinicError(
                    409,
                    'SLOT_UNAVAILABLE',
                    'Another appointment overlaps this time. Nothing was booked; choose a refreshed slot.'
                );
            }
        }
        const now = new Date().toISOString();
        for (let i = 0; i < buckets.length; i++) {
            this.locks.set(ids[i], { _id: ids[i], clinicId, doctorId, bucketStart: buckets[i], appointmentId, createdAt: now });
        }
        return ids;
    }

    async release(clinicId: string, appointmentId: string) {
        let removed = 0;
        for (const [id, doc] of this.locks) {
            if (doc.clinicId === clinicId && doc.appointmentId === appointmentId) {
                this.locks.delete(id);
                removed++;
            }
        }
        return removed;
    }

    async swap(
        clinicId: string,
        appointmentId: string,
        oldDoctorId: string,
        oldStartIso: string,
        oldEndIso: string,
        newDoctorId: string,
        newStartIso: string,
        newEndIso: string
    ) {
        const oldIds = new Set(slotBucketsFor(oldStartIso, oldEndIso).map(b => lockId(clinicId, oldDoctorId, b)));
        const newBuckets = slotBucketsFor(newStartIso, newEndIso);
        const newIds = newBuckets.map(b => lockId(clinicId, newDoctorId, b));
        const toAcquire = newBuckets.filter(b => !oldIds.has(lockId(clinicId, newDoctorId, b)));
        for (const bucketStart of toAcquire) {
            if (this.locks.has(lockId(clinicId, newDoctorId, bucketStart))) {
                throw new ClinicError(
                    409,
                    'SLOT_UNAVAILABLE',
                    'The proposed slot overlaps another booking. Your original appointment is unchanged.'
                );
            }
        }
        const now = new Date().toISOString();
        for (const bucketStart of toAcquire) {
            const _id = lockId(clinicId, newDoctorId, bucketStart);
            this.locks.set(_id, { _id, clinicId, doctorId: newDoctorId, bucketStart, appointmentId, createdAt: now });
        }
        for (const id of oldIds) {
            if (!newIds.includes(id)) this.locks.delete(id);
        }
        return newIds;
    }
}
