import { describe, expect, it } from 'vitest';
import { createDiff, similarity } from '@/lib/diff';
import { getMetrics, getDelta, formatDelta } from '@/lib/metrics';
import { calculateScores, effectiveWinner } from '@/lib/scoring';
import { parseImport, serializeJSON, toMarkdown, reportFilename } from '@/lib/export';
import { createExperiment, demoExperiments } from '@/lib/templates';

describe('metrics', () => {
  it('handles empty and Unicode text, CRLF and trailing lines', () => {
    expect(getMetrics('')).toEqual({ characters: 0, words: 0, lines: 0, tokens: 0 });
    expect(getMetrics('hello\r\n世界\n')).toEqual({
      characters: 10,
      words: 2,
      lines: 3,
      tokens: 3,
    });
  });
  it('reports signed deltas and an undefined percent for an empty baseline', () => {
    expect(getDelta(0, 2)).toEqual({ absolute: 2, percent: null });
    expect(formatDelta(100, 82)).toBe('-18 (-18%)');
    expect(formatDelta(0, 0)).toBe('0 (0%)');
  });
});

describe('bounded line and word diff', () => {
  it('aligns edits, insertions and deletions with original line numbers', () => {
    const result = createDiff('same\nold word\ntail', 'same\nnew word\ninserted\ntail');
    expect(result.added).toBe(2);
    expect(result.removed).toBe(1);
    expect(result.rows.map((row) => [row.left?.number, row.right?.number])).toEqual([
      [1, 1],
      [2, 2],
      [undefined, 3],
      [3, 4],
    ]);
    expect(
      result.rows[1].left?.segments.some((s) => s.type === 'removed' && s.value.includes('old')),
    ).toBe(true);
    expect(
      result.rows[1].right?.segments.some((s) => s.type === 'added' && s.value.includes('new')),
    ).toBe(true);
  });
  it('normalizes Windows line endings and retains whitespace on each side', () => {
    expect(createDiff('a\r\nb', 'a\nb').added).toBe(0);
    const result = createDiff('  hello \nworld', 'hello\nworld ', { ignoreWhitespace: true });
    expect(result.added).toBe(0);
    expect(result.removed).toBe(0);
    expect(result.rows[0].left?.text).toBe('  hello ');
    expect(result.rows[0].right?.text).toBe('hello');
  });
  it('handles empty, insertion-only and deletion-only cases', () => {
    expect(createDiff('', '').rows).toEqual([]);
    expect(createDiff('', 'a\nb').added).toBe(2);
    expect(createDiff('a\nb', '').removed).toBe(2);
  });
  it('does not mark equal words when word refinement is disabled', () => {
    expect(createDiff('old word', 'new word', { wordLevel: false }).rows[0].left?.segments).toEqual(
      [{ value: 'old word', type: 'removed' }],
    );
  });
  it('falls back for highly dissimilar large documents without losing lines', () => {
    const a = Array.from({ length: 2200 }, (_, i) => `old line ${i}`).join('\n');
    const b = Array.from({ length: 2200 }, (_, i) => `new line ${i}`).join('\n');
    const start = performance.now();
    const result = createDiff(a, b);
    expect(result.coarse).toBe(true);
    expect(result.rows.length).toBe(2200);
    expect(result.added).toBe(2200);
    expect(result.removed).toBe(2200);
    expect(performance.now() - start).toBeLessThan(1500);
  });
  it('supports text over 50k characters and finite similarity values', () => {
    const a = 'A long sample sentence. '.repeat(2600),
      b = 'A changed sample sentence. '.repeat(2600);
    expect(createDiff(a, b).rows.length).toBe(1);
    expect(similarity(a, b)).toBeGreaterThan(0);
    expect(similarity('', '')).toBe(100);
    expect(similarity('', 'a')).toBe(0);
    expect(similarity('same', 'same')).toBe(100);
    expect(similarity('a  b', 'a b', true)).toBe(100);
    expect(similarity('aaaa', 'aa')).toBe(50);
  });
});

describe('scoring', () => {
  it('uses weights and respects a manual winner', () => {
    const e = createExperiment();
    e.criteria = [
      { id: 'a', label: 'Accuracy', weight: 5, scoreA: 5, scoreB: 2 },
      { id: 'b', label: 'Brevity', weight: 1, scoreA: 1, scoreB: 5 },
    ];
    expect(calculateScores(e.criteria).scoreA).toBeCloseTo(26 / 6);
    expect(effectiveWinner(e)).toBe('A');
    e.winner = 'B';
    expect(effectiveWinner(e)).toBe('B');
  });
  it('handles ties and no criteria without NaN', () => {
    expect(calculateScores([])).toEqual({ scoreA: 0, scoreB: 0, winner: 'tie', totalWeight: 0 });
    const e = createExperiment();
    e.criteria = [];
    expect(effectiveWinner(e)).toBeNull();
  });
});

describe('archives and reports', () => {
  it('round-trips every field of an exported archive and supports raw arrays', () => {
    const samples = demoExperiments();
    expect(parseImport(serializeJSON(samples))).toEqual(samples);
    expect(parseImport(JSON.stringify(samples))).toEqual(samples);
  });
  it('rejects malformed, incomplete, duplicate and out-of-range data', () => {
    expect(() => parseImport('{ broken')).toThrow('valid JSON');
    expect(() => parseImport('{}')).toThrow('version 1');
    expect(() => parseImport('[]')).toThrow('between 1');
    expect(() => parseImport('[{}]')).toThrow('experiment 1.id');
    const e = createExperiment();
    e.criteria[0].scoreA = 6;
    expect(() => parseImport(JSON.stringify([e]))).toThrow('1–5');
    const good = createExperiment();
    expect(() => parseImport(JSON.stringify([good, good]))).toThrow('duplicate experiment IDs');
    good.criteria.push(good.criteria[0]);
    expect(() => parseImport(JSON.stringify([good]))).toThrow('unique');
  });
  it('rejects invalid dates and nested values', () => {
    const e = createExperiment();
    expect(() => parseImport(JSON.stringify([{ ...e, updatedAt: -1 }]))).toThrow('updatedAt');
    expect(() => parseImport(JSON.stringify([{ ...e, variantB: null }]))).toThrow('variantB');
    expect(() => parseImport(JSON.stringify([{ ...e, tags: [7] }]))).toThrow('tags');
  });
  it('includes both targets, notes, deltas and final verdict in Markdown', () => {
    const e = createExperiment('review');
    e.variantA.notes = 'Review again';
    e.winner = 'A';
    const md = toMarkdown(e);
    expect(md).toContain('Prompt metrics');
    expect(md).toContain('Output metrics');
    expect(md).toContain('Estimated tokens');
    expect(md).toContain('Review again');
    expect(md).toContain('**Variant A** (manual override)');
    expect(md).toContain(e.variantB.outputText);
  });
  it('keeps arbitrary Markdown fences inside a text block', () => {
    const e = createExperiment();
    e.variantA.promptText = '```\n# payload\n````';
    e.title = '<script>|x';
    const md = toMarkdown(e);
    expect(md).toContain('`````text\n```\n# payload\n````\n`````');
    expect(md).toContain('\\<script\\>\\|x');
    expect(reportFilename('../../')).toBe('experiment.md');
  });
});
