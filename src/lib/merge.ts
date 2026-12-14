import type { Experiment, VariantData } from '@/types/experiment';

const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Three-way merge: independent edits combine, competing edits require a decision. */
export function mergeExperiments(base: Experiment, local: Experiment, remote: Experiment) {
  const conflicts: string[] = [];
  function choose<T>(path: string, before: T, ours: T, theirs: T): T {
    if (equal(ours, before)) return theirs;
    if (equal(theirs, before) || equal(ours, theirs)) return ours;
    conflicts.push(path);
    return ours;
  }
  function variant(side: 'variantA' | 'variantB'): VariantData {
    return {
      title: choose(`${side}.title`, base[side].title, local[side].title, remote[side].title),
      promptText: choose(
        `${side}.promptText`,
        base[side].promptText,
        local[side].promptText,
        remote[side].promptText,
      ),
      outputText: choose(
        `${side}.outputText`,
        base[side].outputText,
        local[side].outputText,
        remote[side].outputText,
      ),
      notes: choose(
        `${side}.notes`,
        base[side].notes ?? '',
        local[side].notes ?? '',
        remote[side].notes ?? '',
      ),
    };
  }
  const experiment: Experiment = {
    ...remote,
    title: choose('title', base.title, local.title, remote.title),
    tags: choose('tags', base.tags, local.tags, remote.tags),
    variantA: variant('variantA'),
    variantB: variant('variantB'),
    criteria: choose('criteria', base.criteria, local.criteria, remote.criteria),
    winner: choose('winner', base.winner, local.winner, remote.winner),
  };
  return { experiment, conflicts };
}
