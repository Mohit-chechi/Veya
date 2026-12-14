import { Collection, MongoClient } from 'mongodb';
import { getDatabaseConfig } from '../../config/database';
import { ClinicError, ClinicLedger } from './types';
import { CLINIC_ID, DEFAULT_CLINIC } from './defaults';
/** Atomic pilot ledger: schedules, reservations, reviews and receipts commit together.
 * MongoDB compare-and-set, not a process mutex, prevents races on standalone deployments.
 * Bounded to one clinic / 8 MiB; larger deployments need transactional partitioning. */
export interface LedgerStore {
    read(): Promise<ClinicLedger>;
    compareAndSet(version: number, next: ClinicLedger): Promise<boolean>;
}
export const initialLedger = (): ClinicLedger => ({ _id: CLINIC_ID, version: 0, config: structuredClone(DEFAULT_CLINIC), appointments: [], patients: [], drafts: [], requests: [], receipts: [], events: [] });
let client: MongoClient | null = null;
let connecting: Promise<MongoClient> | null = null;
export async function clinicDatabase() {
    if (!connecting) {
        const attempt = (async () => {
            const { uri } = getDatabaseConfig();
            const candidate = new MongoClient(process.env.CURAAI_MONGODB_URI?.trim() || uri, { serverSelectionTimeoutMS: 5000 });
            try { await candidate.connect(); client = candidate; return candidate; }
            catch { await candidate.close(); throw new ClinicError(503, 'CLINIC_UNAVAILABLE', 'Clinic storage is unavailable. Existing appointments are unchanged.'); }
        })();
        connecting = attempt;
        void attempt.catch(() => { if (connecting === attempt) connecting = null; });
    }
    const connection = await connecting;
    return connection.db(process.env.CURAAI_DB_NAME?.trim() || `${getDatabaseConfig().dbName}_curaai`);
}
export async function closeClinicDatabase() { await client?.close(); client = null; connecting = null; }
export class MongoLedgerStore implements LedgerStore {
    private async collection(): Promise<Collection<ClinicLedger>> { return (await clinicDatabase()).collection<ClinicLedger>('calendar'); }
    async read() { const c = await this.collection(); let record = await c.findOne({ _id: CLINIC_ID }); if (!record) {
        try {
            await c.insertOne(initialLedger());
        }
        catch (e) {
            if ((e as {
                code?: number;
            }).code !== 11000)
                throw e;
        }
        record = await c.findOne({ _id: CLINIC_ID });
    } return record!; }
    async compareAndSet(version: number, next: ClinicLedger) { return (await (await this.collection()).replaceOne({ _id: CLINIC_ID, version }, next)).matchedCount === 1; }
}
export class MemoryLedgerStore implements LedgerStore {
    private ledger = initialLedger();
    async read() { return structuredClone(this.ledger); }
    async compareAndSet(version: number, next: ClinicLedger) { if (this.ledger.version !== version)
        return false; this.ledger = structuredClone(next); return true; }
}
export async function mutateLedger<T>(store: LedgerStore, fn: (ledger: ClinicLedger) => T): Promise<T> {
    for (let attempt = 0; attempt < 50; attempt++) {
        const ledger = await store.read();
        const version = ledger.version;
        const result = fn(ledger);
        ledger.version++;
        if (Buffer.byteLength(JSON.stringify(ledger)) > 8 * 1024 * 1024)
            throw new ClinicError(503, 'CAPACITY_LIMIT', 'Clinic record capacity needs an administrator review. Nothing was saved.');
        if (await store.compareAndSet(version, ledger))
            return result;
    }
    throw new ClinicError(409, 'CALENDAR_BUSY', 'The calendar changed. Please retry with the same confirmation.');
}
export const ledgerStore = new MongoLedgerStore();
