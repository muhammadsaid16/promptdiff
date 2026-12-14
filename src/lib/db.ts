import Dexie, { type Table } from 'dexie';
import type { Experiment } from '@/types/experiment';
import { demoExperiments } from './templates';

export class PromptDiffDatabase extends Dexie {
  experiments!: Table<Experiment, string>;
  constructor(name = 'promptdiff-studio') {
    super(name);
    this.version(1).stores({ experiments: 'id, title, updatedAt, *tags' });
  }
}
export const db = new PromptDiffDatabase();

export async function seedIfEmpty(database = db): Promise<void> {
  await database.transaction('rw', database.experiments, async () => {
    if ((await database.experiments.count()) === 0)
      await database.experiments.bulkAdd(demoExperiments());
  });
}

/** Reset only the two demo IDs. User-created/imported experiments stay intact. */
export async function resetDemoData(database = db): Promise<void> {
  await database.transaction('rw', database.experiments, async () => {
    const samples = demoExperiments();
    for (const sample of samples) {
      const previous = await database.experiments.get(sample.id);
      sample.updatedAt = Math.max(Date.now(), (previous?.updatedAt ?? 0) + 1);
    }
    await database.experiments.bulkPut(samples);
  });
}
