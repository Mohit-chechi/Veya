import { Collection } from 'mongodb';
import { getDatabaseConfig } from '../../config/database';
import { closeAllMongoClients, getSharedMongoClient } from '../db/mongo-client';
import { ClinicError, ClinicLedger, WorkflowEvent } from './types';
import { CLINIC_ID, DEFAULT_CLINIC } from './defaults';
import { NormalizedClinicStore } from './normalized-store';

/**
 * Clinic persistence seam implemented by:
 *   - `NormalizedClinicStore` (default production/dev store across 8 indexed collections + 15-min slot locks)
 *   - `MongoLedgerStore` (legacy single-document 8 MiB pilot store kept for migration tests)
 *   - `MemoryLedgerStore` (in-memory deterministic test double)
 */
export interface LedgerStore {
    readonly normalized?: boolean;
    read(): Promise<ClinicLedger>;
    compareAndSet(version: number, next: ClinicLedger, prev?: ClinicLedger): Promise<boolean>;
    appendAuditEvent?(event: WorkflowEvent): Promise<void>;
}

export const initialLedger = (): ClinicLedger => ({
    _id: CLINIC_ID,
    version: 0,
    config: structuredClone(DEFAULT_CLINIC),
    appointments: [],
    patients: [],
    drafts: [],
    requests: [],
    receipts: [],
    events: [],
});

export async function clinicDatabase() {
    try {
        const { uri, dbName } = getDatabaseConfig();
        const client = await getSharedMongoClient(process.env.CURAAI_MONGODB_URI?.trim() || uri);
        return client.db(process.env.CURAAI_DB_NAME?.trim() || `${dbName}_curaai`);
    } catch {
        throw new ClinicError(
            503,
            'CLINIC_UNAVAILABLE',
            'Clinic storage is unavailable. Existing appointments are unchanged.'
        );
    }
}

export async function closeClinicDatabase() {
    await closeAllMongoClients();
}

export class MongoLedgerStore implements LedgerStore {
    private async collection(): Promise<Collection<ClinicLedger>> {
        return (await clinicDatabase()).collection<ClinicLedger>('calendar');
    }
    async read() {
        const c = await this.collection();
        let record = await c.findOne({ _id: CLINIC_ID });
        if (!record) {
            try {
                await c.insertOne(initialLedger());
            } catch (e) {
                if ((e as { code?: number }).code !== 11000) throw e;
            }
            record = await c.findOne({ _id: CLINIC_ID });
        }
        return record!;
    }
    async compareAndSet(version: number, next: ClinicLedger) {
        return (await (await this.collection()).replaceOne({ _id: CLINIC_ID, version }, next)).matchedCount === 1;
    }
}

export class MemoryLedgerStore implements LedgerStore {
    readonly normalized = true;
    private ledger = initialLedger();
    async read() {
        return structuredClone(this.ledger);
    }
    async compareAndSet(version: number, next: ClinicLedger) {
        if (this.ledger.version !== version) return false;
        this.ledger = structuredClone(next);
        return true;
    }
}

export async function mutateLedger<T>(store: LedgerStore, fn: (ledger: ClinicLedger) => T): Promise<T> {
    for (let attempt = 0; attempt < 50; attempt++) {
        const prev = await store.read();
        const ledger = structuredClone(prev);
        const version = ledger.version;
        const result = fn(ledger);
        ledger.version++;
        if (!store.normalized && Buffer.byteLength(JSON.stringify(ledger)) > 8 * 1024 * 1024) {
            throw new ClinicError(
                503,
                'CAPACITY_LIMIT',
                'Clinic record capacity needs an administrator review. Nothing was saved.'
            );
        }
        if (await store.compareAndSet(version, ledger, prev)) return result;
    }
    throw new ClinicError(409, 'CALENDAR_BUSY', 'The calendar changed. Please retry with the same confirmation.');
}

export { NormalizedClinicStore };
export const ledgerStore: LedgerStore = new NormalizedClinicStore();
