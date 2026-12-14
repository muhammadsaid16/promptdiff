import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PromptDiffDatabase, saveExperiment, SaveConflictError } from '@/lib/db';
import { createExperiment } from '@/lib/templates';
import { mergeExperiments } from '@/lib/merge';
import { ExperimentSession } from '@/lib/drafts';
import { createArchiveParts, parseImport, serializeJSON } from '@/lib/export';
const databases: PromptDiffDatabase[] = [];
async function setup() {
  const database = new PromptDiffDatabase(`recovery-${crypto.randomUUID()}`);
  databases.push(database);
  const experiment = { ...createExperiment(), revision: crypto.randomUUID() };
  await database.experiments.add(experiment);
  return { database, experiment };
}
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(databases.splice(0).map((database) => database.delete()));
});
describe('conflict-safe persistence', () => {
  it('combines independent changes from two stale snapshots under one write transaction', async () => {
    const { database, experiment } = await setup();
    const a = { ...experiment, variantA: { ...experiment.variantA, promptText: 'Tab A' } };
    const b = { ...experiment, variantB: { ...experiment.variantB, promptText: 'Tab B' } };
    const [first, second] = await Promise.all([
      saveExperiment(a, experiment, database),
      saveExperiment(b, experiment, database),
    ]);
    const stored = await database.experiments.get(experiment.id);
    expect(stored?.variantA.promptText).toBe('Tab A');
    expect(stored?.variantB.promptText).toBe('Tab B');
    expect(first.revision).not.toBe(second.revision);
  });
  it('keeps the stored version when two tabs change the same field', async () => {
    const { database, experiment } = await setup();
    await saveExperiment({ ...experiment, title: 'Remote title' }, experiment, database);
    await expect(
      saveExperiment({ ...experiment, title: 'Local title' }, experiment, database),
    ).rejects.toBeInstanceOf(SaveConflictError);
    expect((await database.experiments.get(experiment.id))?.title).toBe('Remote title');
  });
  it('treats equivalent edits as compatible and rubric changes conservatively', () => {
    const base = createExperiment(),
      a = { ...base, title: 'Same title' },
      b = { ...base, title: 'Same title' };
    expect(mergeExperiments(base, a, b).conflicts).toEqual([]);
    a.criteria = a.criteria.map((c) => ({ ...c, scoreA: 5 }));
    b.criteria = b.criteria.map((c) => ({ ...c, scoreB: 1 }));
    expect(mergeExperiments(base, a, b).conflicts).toEqual(['criteria']);
  });
  it('upgrades a version-1 database without changing experiment content', async () => {
    const name = `migration-${crypto.randomUUID()}`,
      legacy = new Dexie(name);
    legacy.version(1).stores({ experiments: 'id, title, updatedAt, *tags' });
    const experiment = createExperiment();
    await legacy.table('experiments').add(experiment);
    legacy.close();
    const upgraded = new PromptDiffDatabase(name);
    databases.push(upgraded);
    const stored = await upgraded.experiments.get(experiment.id);
    expect(stored?.revision).toBeTypeOf('string');
    expect(stored?.variantA).toEqual(experiment.variantA);
  });
});
describe('draft sessions', () => {
  it('retains a failed draft, stops further writes until retry, and saves the latest edits', async () => {
    const { database, experiment } = await setup();
    const session = new ExperimentSession(experiment, database, false);
    const put = vi
      .spyOn(database.experiments, 'put')
      .mockRejectedValue(new Error('Quota exhausted'));
    session.update({ title: 'Unsaved title' });
    await vi.waitFor(() => expect(session.getSnapshot().status).toBe('error'));
    session.update({ title: 'Latest unsaved title' });
    expect(session.getSnapshot().experiment.title).toBe('Latest unsaved title');
    expect(put).toHaveBeenCalledTimes(1);
    put.mockRestore();
    session.retry();
    await vi.waitFor(() => expect(session.getSnapshot().status).toBe('saved'));
    expect((await database.experiments.get(experiment.id))?.title).toBe('Latest unsaved title');
  });
  it('keeps a conflicting draft and saves it as a separate recoverable copy', async () => {
    const { database, experiment } = await setup();
    const session = new ExperimentSession(experiment, database, false);
    await saveExperiment({ ...experiment, title: 'Other tab' }, experiment, database);
    session.update({ title: 'This tab' });
    await vi.waitFor(() => expect(session.getSnapshot().status).toBe('conflict'));
    expect(session.getSnapshot().experiment.title).toBe('This tab');
    const copy = await session.saveCopy();
    expect(copy.id).not.toBe(experiment.id);
    expect(copy.title).toContain('This tab');
    expect((await database.experiments.get(experiment.id))?.title).toBe('Other tab');
    expect(await database.experiments.count()).toBe(2);
  });
});
describe('restorable archives', () => {
  it('restores a legacy field over the editor limit without truncation', () => {
    const experiment = createExperiment();
    experiment.variantA.promptText = 'x'.repeat(1_000_001);
    expect(parseImport(serializeJSON([experiment]))[0].variantA.promptText).toBe(
      experiment.variantA.promptText,
    );
  });
  it('splits UTF-8-heavy archives into independently valid backup files', () => {
    const experiments = Array.from({ length: 8 }, () => {
      const e = createExperiment();
      e.variantA.promptText = '世界'.repeat(200);
      return e;
    });
    const parts = createArchiveParts(experiments, 5000);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((part) => new TextEncoder().encode(part).length <= 5000)).toBe(true);
    expect(parts.flatMap(parseImport)).toEqual(experiments);
  });
  it('splits more than 1,000 experiments and handles an empty backup', () => {
    const experiments = Array.from({ length: 1001 }, () => createExperiment());
    const parts = createArchiveParts(experiments);
    expect(parts).toHaveLength(2);
    expect(parts.flatMap(parseImport)).toEqual(experiments);
    expect(parseImport(createArchiveParts([])[0])).toEqual([]);
  });
});
