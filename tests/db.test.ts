import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { PromptDiffDatabase, resetDemoData, seedIfEmpty } from '@/lib/db';
import { createExperiment } from '@/lib/templates';
import { enqueueWrite, waitForWrites } from '@/lib/persistence';
const databases: PromptDiffDatabase[] = [];
function database() {
  const db = new PromptDiffDatabase(`test-${crypto.randomUUID()}`);
  databases.push(db);
  return db;
}
afterEach(async () => {
  await Promise.all(databases.splice(0).map((db) => db.delete()));
});
describe('local persistence', () => {
  it('seeds exactly once even when initialization happens concurrently', async () => {
    const db = database();
    await Promise.all([seedIfEmpty(db), seedIfEmpty(db)]);
    expect(await db.experiments.count()).toBe(2);
    const sample = (await db.experiments.toArray())[0];
    await db.experiments.update(sample.id, { title: 'My revision' });
    await seedIfEmpty(db);
    expect((await db.experiments.get(sample.id))?.title).toBe('My revision');
  });
  it('restores demos with newer revisions and preserves custom experiments', async () => {
    const db = database();
    await seedIfEmpty(db);
    const custom = createExperiment();
    await db.experiments.add(custom);
    const timestamp = Date.now() + 1000;
    await db.experiments.update('demo-prd', { title: 'Changed', updatedAt: timestamp });
    await resetDemoData(db);
    expect((await db.experiments.get('demo-prd'))?.title).toBe('PRD Extraction Comparison');
    expect((await db.experiments.get('demo-prd'))?.updatedAt).toBeGreaterThan(timestamp);
    expect(await db.experiments.get(custom.id)).toEqual(custom);
  });
  it('rolls back an invalid multi-record write', async () => {
    const db = database();
    const e = createExperiment();
    await expect(
      db.transaction('rw', db.experiments, () => db.experiments.bulkAdd([e, e])),
    ).rejects.toThrow();
    expect(await db.experiments.count()).toBe(0);
  });
  it('serializes writes and recovers the queue after a failed write', async () => {
    const order: number[] = [];
    const one = enqueueWrite(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      order.push(1);
    });
    const bad = enqueueWrite(async () => {
      throw new Error('test failure');
    });
    const two = enqueueWrite(async () => {
      order.push(2);
    });
    await expect(bad).rejects.toThrow('test failure');
    await Promise.all([one, two, waitForWrites()]);
    expect(order).toEqual([1, 2]);
  });
});
