import Dexie, { type Table } from 'dexie';
import type { Experiment } from '@/types/experiment';
import { demoExperiments } from './templates';
import { mergeExperiments } from './merge';

export type StoredExperiment = Experiment & { revision?: string };

export class PromptDiffDatabase extends Dexie {
  experiments!: Table<StoredExperiment, string>;
  constructor(name = 'promptdiff-studio') {
    super(name);
    this.version(1).stores({ experiments: 'id, title, updatedAt, *tags' });
    this.version(2)
      .stores({ experiments: 'id, title, updatedAt, *tags' })
      .upgrade((transaction) =>
        transaction
          .table<StoredExperiment>('experiments')
          .toCollection()
          .modify((experiment) => {
            experiment.revision = crypto.randomUUID();
          }),
      );
  }
}
export const db = new PromptDiffDatabase();

export async function seedIfEmpty(database = db): Promise<void> {
  await database.transaction('rw', database.experiments, async () => {
    if ((await database.experiments.count()) === 0)
      await database.experiments.bulkAdd(
        demoExperiments().map((experiment) => ({ ...experiment, revision: crypto.randomUUID() })),
      );
  });
}

/** Reset only the two demo IDs. User-created/imported experiments stay intact. */
export async function resetDemoData(database = db): Promise<void> {
  await database.transaction('rw', database.experiments, async () => {
    const samples: StoredExperiment[] = demoExperiments();
    for (const sample of samples) {
      const previous = await database.experiments.get(sample.id);
      sample.revision = crypto.randomUUID();
      sample.updatedAt = Math.max(Date.now(), (previous?.updatedAt ?? 0) + 1);
    }
    await database.experiments.bulkPut(samples);
  });
}

export class SaveConflictError extends Error {
  constructor(
    public readonly latest: StoredExperiment | null,
    public readonly fields: string[],
  ) {
    super('This experiment changed in another tab. Both versions have been kept.');
    this.name = 'SaveConflictError';
  }
}

/** Read, merge, and write under a single cross-tab IndexedDB write transaction. */
export async function saveExperiment(
  draft: Experiment,
  base: StoredExperiment,
  database = db,
): Promise<StoredExperiment> {
  return database.transaction('rw', database.experiments, async () => {
    const latest = await database.experiments.get(draft.id);
    if (!latest) throw new SaveConflictError(null, ['Experiment removed']);
    const { experiment, conflicts } = mergeExperiments(base, draft, latest);
    if (conflicts.length) throw new SaveConflictError(latest, conflicts);
    const saved = {
      ...experiment,
      revision: crypto.randomUUID(),
      updatedAt: Math.max(Date.now(), latest.updatedAt + 1, draft.updatedAt),
    };
    await database.experiments.put(saved);
    return saved;
  });
}
