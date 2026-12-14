import type { EvaluationCriterion, Experiment, VariantData } from '@/types/experiment';
import { formatDelta, getMetrics } from './metrics';
import { calculateScores, effectiveWinner } from './scoring';
import { similarity } from './diff';
import { MAX_ARCHIVE_BYTES, MAX_ARCHIVE_EXPERIMENTS } from './limits';

export const MAX_IMPORT_BYTES = MAX_ARCHIVE_BYTES;
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
function invalid(path: string): never {
  throw new Error(`Invalid ${path}. Check the PromptDiff JSON format and try again.`);
}
function string(value: unknown, path: string, max = MAX_ARCHIVE_BYTES): string {
  if (typeof value !== 'string' || value.length > max) return invalid(path);
  return value;
}
function rating(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 5)
    return invalid(`${path} (must be 1–5)`);
  return value;
}
function timestamp(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > 8.64e15)
    return invalid(path);
  return value;
}
function variant(value: unknown, path: string): VariantData {
  if (!record(value)) return invalid(path);
  return {
    title: string(value.title, `${path}.title`, 200),
    promptText: string(value.promptText, `${path}.promptText`),
    outputText: string(value.outputText, `${path}.outputText`),
    ...(value.notes === undefined ? {} : { notes: string(value.notes, `${path}.notes`) }),
  };
}
function criterion(value: unknown, path: string): EvaluationCriterion {
  if (!record(value)) return invalid(path);
  const id = string(value.id, `${path}.id`, 200);
  if (!id.trim()) return invalid(`${path}.id`);
  return {
    id,
    label: string(value.label, `${path}.label`, 200),
    weight: rating(value.weight, `${path}.weight`),
    scoreA: rating(value.scoreA, `${path}.scoreA`),
    scoreB: rating(value.scoreB, `${path}.scoreB`),
  };
}
export function validateExperiment(value: unknown, path = 'experiment'): Experiment {
  if (!record(value)) return invalid(path);
  const id = string(value.id, `${path}.id`, 200);
  if (!id.trim()) return invalid(`${path}.id`);
  if (!Array.isArray(value.tags) || value.tags.length > 50) return invalid(`${path}.tags`);
  if (!Array.isArray(value.criteria) || value.criteria.length > 100)
    return invalid(`${path}.criteria`);
  if (
    value.winner !== null &&
    value.winner !== 'A' &&
    value.winner !== 'B' &&
    value.winner !== 'tie'
  )
    return invalid(`${path}.winner`);
  const criteria = value.criteria.map((c, i) => criterion(c, `${path}.criteria[${i}]`));
  if (new Set(criteria.map((c) => c.id)).size !== criteria.length)
    return invalid(`${path}.criteria IDs (must be unique)`);
  const createdAt = timestamp(value.createdAt, `${path}.createdAt`);
  const updatedAt = timestamp(value.updatedAt, `${path}.updatedAt`);
  if (updatedAt < createdAt) return invalid(`${path}.updatedAt`);
  return {
    id,
    title: string(value.title, `${path}.title`, 300),
    tags: [...new Set(value.tags.map((tag, i) => string(tag, `${path}.tags[${i}]`, 50)))],
    variantA: variant(value.variantA, `${path}.variantA`),
    variantB: variant(value.variantB, `${path}.variantB`),
    criteria,
    winner: value.winner,
    createdAt,
    updatedAt,
  };
}
export function parseImport(json: string): Experiment[] {
  if (new TextEncoder().encode(json).length > MAX_IMPORT_BYTES)
    throw new Error('This file is over 64 MB. Import the individual parts of your backup.');
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw new Error('This file is not valid JSON. Choose a PromptDiff JSON export.');
  }
  if (record(value)) {
    if (value.format !== 'promptdiff-studio' || value.version !== 1)
      throw new Error('Unsupported archive. Expected PromptDiff Studio format version 1.');
    value = value.experiments;
  }
  if (!Array.isArray(value) || value.length > MAX_ARCHIVE_EXPERIMENTS)
    throw new Error(
      'An archive can contain at most 1,000 experiments. Import each backup part separately.',
    );
  const experiments = value.map((e, i) => validateExperiment(e, `experiment ${i + 1}`));
  if (new Set(experiments.map((e) => e.id)).size !== experiments.length)
    throw new Error('The archive contains duplicate experiment IDs. No data was imported.');
  return experiments;
}
export function serializeJSON(experiments: Experiment[]): string {
  const validated = experiments.map((e) => validateExperiment(e));
  if (
    validated.length > MAX_ARCHIVE_EXPERIMENTS ||
    new Set(validated.map((e) => e.id)).size !== validated.length
  )
    throw new Error('Archive contains too many experiments or duplicate IDs. Export it in parts.');
  const json = JSON.stringify({
    format: 'promptdiff-studio',
    version: 1,
    exportedAt: new Date().toISOString(),
    experiments: validated,
  });
  if (new TextEncoder().encode(json).length > MAX_ARCHIVE_BYTES)
    throw new Error('This archive is over 64 MB. Export it in parts.');
  return json;
}

/** Each generated file satisfies the exact importer contract, including UTF-8 size. */
export function createArchiveParts(
  experiments: Experiment[],
  maxBytes = MAX_ARCHIVE_BYTES,
): string[] {
  const validated = experiments.map((e) => validateExperiment(e));
  if (new Set(validated.map((e) => e.id)).size !== validated.length)
    throw new Error('Duplicate experiment IDs cannot be backed up.');
  const parts: string[] = [];
  let group: Experiment[] = [],
    bytes = 256;
  for (const experiment of validated) {
    const size = new TextEncoder().encode(JSON.stringify(experiment)).length + 1;
    if (size + 256 > maxBytes)
      throw new Error(
        `"${experiment.title}" is too large for a backup part. Export its Markdown report and shorten the text before archiving.`,
      );
    if (bytes + size > maxBytes || group.length === MAX_ARCHIVE_EXPERIMENTS) {
      parts.push(serializeJSON(group));
      group = [];
      bytes = 256;
    }
    group.push(experiment);
    bytes += size;
  }
  if (group.length || !parts.length) parts.push(serializeJSON(group));
  return parts;
}
const safe = (text: string) => text.replace(/[\\`*_{}\[\]<>#|]/gu, '\\$&').replace(/\r?\n/gu, ' ');
function code(text: string): string {
  const longest = (text.match(/`+/gu) ?? []).reduce((max, run) => Math.max(max, run.length), 2);
  const fence = '`'.repeat(longest + 1);
  return `${fence}text\n${text}\n${fence}`;
}
export function toMarkdown(experiment: Experiment): string {
  const { scoreA, scoreB } = calculateScores(experiment.criteria);
  const winner = effectiveWinner(experiment);
  const rows = (['promptText', 'outputText'] as const)
    .map((target) => {
      const a = getMetrics(experiment.variantA[target]),
        b = getMetrics(experiment.variantB[target]);
      return `### ${target === 'promptText' ? 'Prompt' : 'Output'} metrics\n\n| Metric | Variant A | Variant B | Delta (B − A) |\n| --- | ---: | ---: | ---: |\n${(['characters', 'words', 'lines', 'tokens'] as const).map((key) => `| ${key === 'tokens' ? 'Estimated tokens' : key} | ${a[key]} | ${b[key]} | ${formatDelta(a[key], b[key])} |`).join('\n')}\n\nText similarity: ${similarity(experiment.variantA[target], experiment.variantB[target])}% (character bigram Dice coefficient).`;
    })
    .join('\n\n');
  return `# ${safe(experiment.title || 'Untitled experiment')}\n\nCreated: ${new Date(experiment.createdAt).toISOString()}  \nUpdated: ${new Date(experiment.updatedAt).toISOString()}  \nTags: ${experiment.tags.map(safe).join(', ') || 'None'}\n\n## Comparison\n\n${rows}\n\nTokens are estimates: ceil(characters / 4), not model-specific counts.\n\n## Evaluation\n\n| Criterion | Weight | A | B |\n| --- | ---: | ---: | ---: |\n${experiment.criteria.map((c) => `| ${safe(c.label)} | ${c.weight} | ${c.scoreA} | ${c.scoreB} |`).join('\n')}\n\nWeighted scores: **A ${scoreA.toFixed(1)}/5** · **B ${scoreB.toFixed(1)}/5**.\n\nVerdict: **${winner === 'tie' ? 'Tie' : winner ? `Variant ${winner}` : 'Not evaluated'}** (${experiment.winner === null ? 'automatic recommendation' : 'manual override'}).\n\n${(
    ['A', 'B'] as const
  )
    .map((side) => {
      const variant = side === 'A' ? experiment.variantA : experiment.variantB;
      return `## Variant ${side}: ${safe(variant.title)}\n\n### Prompt\n\n${code(variant.promptText)}\n\n### Output\n\n${code(variant.outputText)}${variant.notes ? `\n\n### Notes\n\n${code(variant.notes)}` : ''}`;
    })
    .join('\n\n')}\n`;
}
export function reportFilename(title: string): string {
  return `${
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/gu, '-')
      .replace(/^-|-$/gu, '')
      .slice(0, 80) || 'experiment'
  }.md`;
}
