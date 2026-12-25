import 'dotenv/config';
import assert from 'node:assert/strict';
import { MongoClient } from 'mongodb';
import { MemorySlotLockStore, MongoSlotLockStore, SlotLockStore, slotBucketsFor } from '../../services/clinic/slot-locks';
import { CLINIC_ID } from '../../services/clinic/defaults';

async function runContract(
    name: string,
    makeStore: () => Promise<SlotLockStore>,
    countLocks: (store: SlotLockStore) => Promise<number>
) {
    // 1. Partial overlap rejected cleanly without leaking buckets
    const store = await makeStore();
    await store.acquire(CLINIC_ID, 'dr-meera', 'appt-1', '2026-12-28T04:30:00.000Z', '2026-12-28T05:00:00.000Z');
    assert.equal(await countLocks(store), 2);

    await assert.rejects(
        store.acquire(CLINIC_ID, 'dr-meera', 'appt-2', '2026-12-28T04:45:00.000Z', '2026-12-28T05:15:00.000Z'),
        /overlaps/i
    );
    assert.equal(await countLocks(store), 2, `[${name}] Failed acquire must leave zero leaked buckets`);
    console.log(`✓ [${name}] Partial overlap (10:00-10:30 vs 10:15-10:45) rejected with zero leaked buckets`);

    // 2. Different doctor can book exact same time independently
    await store.acquire(CLINIC_ID, 'dr-arjun', 'appt-arjun', '2026-12-28T04:30:00.000Z', '2026-12-28T05:00:00.000Z');
    assert.equal(await countLocks(store), 4);

    // 3. Failed reschedule preserves original appointment buckets intact
    await assert.rejects(
        store.swap(
            CLINIC_ID,
            'appt-arjun',
            'dr-arjun',
            '2026-12-28T04:30:00.000Z',
            '2026-12-28T05:00:00.000Z',
            'dr-meera',
            '2026-12-28T04:45:00.000Z',
            '2026-12-28T05:15:00.000Z'
        ),
        /original appointment is unchanged/i
    );
    assert.equal(await countLocks(store), 4);
    console.log(`✓ [${name}] Failed reschedule swap preserves original appointment locks`);

    // 4. Successful overlapping reschedule shifts cleanly (e.g., 10:00-10:30 -> 10:15-10:45)
    await store.swap(
        CLINIC_ID,
        'appt-arjun',
        'dr-arjun',
        '2026-12-28T04:30:00.000Z',
        '2026-12-28T05:00:00.000Z',
        'dr-arjun',
        '2026-12-28T04:45:00.000Z',
        '2026-12-28T05:15:00.000Z'
    );
    assert.equal(await countLocks(store), 4);
    console.log(`✓ [${name}] Overlapping self-reschedule shifts buckets cleanly`);

    // 5. Cancellation releases all buckets so slot becomes re-bookable
    assert.equal(await store.release(CLINIC_ID, 'appt-1'), 2);
    await store.acquire(CLINIC_ID, 'dr-meera', 'appt-rebook', '2026-12-28T04:30:00.000Z', '2026-12-28T05:00:00.000Z');
    assert.equal(await countLocks(store), 4);
    console.log(`✓ [${name}] Cancellation releases all buckets and slot is re-bookable`);

    // 6. Concurrent race yields exactly one winner
    const raceStore = await makeStore();
    const outcomes = await Promise.allSettled(
        Array.from({ length: 10 }, (_, idx) =>
            raceStore.acquire(CLINIC_ID, 'dr-naina', `race-${idx}`, '2026-12-29T06:00:00.000Z', '2026-12-29T06:30:00.000Z')
        )
    );
    const winners = outcomes.filter(o => o.status === 'fulfilled');
    assert.equal(winners.length, 1);
    assert.equal(await countLocks(raceStore), 2);
    console.log(`✓ [${name}] 10-way concurrent acquire produces exactly 1 winner`);
}

async function main() {
    // 0. Bucket generation across durations
    const b15 = slotBucketsFor('2026-12-28T04:30:00.000Z', '2026-12-28T04:45:00.000Z');
    const b30 = slotBucketsFor('2026-12-28T04:30:00.000Z', '2026-12-28T05:00:00.000Z');
    const b45 = slotBucketsFor('2026-12-28T04:30:00.000Z', '2026-12-28T05:15:00.000Z');
    assert.equal(b15.length, 1);
    assert.equal(b30.length, 2);
    assert.equal(b45.length, 3);
    assert.throws(() => slotBucketsFor('2026-12-28T04:35:00.000Z', '2026-12-28T05:00:00.000Z'), /15-minute/);
    assert.throws(() => slotBucketsFor('2026-12-28T05:00:00.000Z', '2026-12-28T04:30:00.000Z'), /end must follow start/);
    console.log('✓ Multi-bucket intervals: 15m=1, 30m=2, 45m=3; misalignment and inverted intervals rejected');

    await runContract(
        'memory',
        async () => new MemorySlotLockStore(),
        async s => (s as MemorySlotLockStore).locks.size
    );

    if (process.argv.includes('--mongo')) {
        const uri = process.env.CURAAI_MONGODB_URI?.trim() || process.env.MONGODB_URI?.trim() || 'mongodb://127.0.0.1:27017';
        const dbName = `veya_slot_locks_test_${Date.now()}`;
        const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
        await client.connect();
        const db = client.db(dbName);
        try {
            await runContract(
                'mongo',
                async () => {
                    await db.collection('slot_locks').deleteMany({});
                    return new MongoSlotLockStore(db);
                },
                async () => db.collection('slot_locks').countDocuments()
            );
        } finally {
            await db.dropDatabase().catch(() => {});
            await client.close();
        }
    }

    console.log('\nAll V2 multi-bucket 15-min slot lock tests PASSED.');
}

main().catch(err => {
    console.error(err);
    process.exitCode = 1;
});
