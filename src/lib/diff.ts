import { diffLines, diffWordsWithSpace, type Change } from 'diff';

export interface DiffSegment {
  value: string;
  type: 'equal' | 'added' | 'removed';
}
export interface DiffCell {
  number: number;
  text: string;
  segments: DiffSegment[];
  changed: boolean;
}
export interface DiffRow {
  left: DiffCell | null;
  right: DiffCell | null;
}
export interface DiffResult {
  rows: DiffRow[];
  added: number;
  removed: number;
  coarse: boolean;
}
export interface DiffOptions {
  ignoreWhitespace?: boolean;
  wordLevel?: boolean;
}

const normalize = (text: string) => text.replace(/\r\n|\r/gu, '\n');
const comparable = (text: string) => text.replace(/\s+/gu, ' ').trim();
const splitLines = (text: string) =>
  text.split('\n').slice(0, text.endsWith('\n') ? -1 : undefined);

/** Bounded Myers line diff with word refinement; never allocates an LCS matrix. */
export function createDiff(a: string, b: string, options: DiffOptions = {}): DiffResult {
  const left = normalize(a),
    right = normalize(b);
  const computed = diffLines(left, right, {
    ignoreWhitespace: options.ignoreWhitespace,
    timeout: 100,
    maxEditLength: 1800,
  });
  let coarse = !computed;
  const changes: Change[] =
    computed ??
    (left === right
      ? [{ value: left, added: false, removed: false, count: splitLines(left).length }]
      : [
          { value: left, removed: true, added: false, count: 1 },
          { value: right, added: true, removed: false, count: 1 },
        ]);
  const originalLines = left.split('\n');
  const modifiedLines = right.split('\n');
  const rows: DiffRow[] = [];
  let lineA = 1,
    lineB = 1,
    added = 0,
    removed = 0;
  const deadline = Date.now() + 80;
  const cell = (text: string, number: number, type: DiffSegment['type']): DiffCell => ({
    text,
    number,
    changed: type !== 'equal',
    segments: [{ value: text, type }],
  });
  for (let i = 0; i < changes.length; i++) {
    const change = changes[i];
    if (!change.value) continue;
    if (!change.added && !change.removed) {
      // Retain each side's original text when whitespace is ignored.
      const lines = splitLines(change.value);
      for (let n = 0; n < lines.length; n++) {
        rows.push({
          left: cell(originalLines[lineA - 1] ?? '', lineA++, 'equal'),
          right: cell(modifiedLines[lineB - 1] ?? '', lineB++, 'equal'),
        });
      }
      continue;
    }
    const deletions = change.removed ? splitLines(change.value) : [];
    let additions = change.added ? splitLines(change.value) : [];
    if (change.removed && changes[i + 1]?.added) additions = splitLines(changes[++i].value);
    removed += deletions.length;
    added += additions.length;
    for (let n = 0; n < Math.max(deletions.length, additions.length); n++) {
      const l = n < deletions.length ? cell(deletions[n], lineA++, 'removed') : null;
      const r = n < additions.length ? cell(additions[n], lineB++, 'added') : null;
      if (
        l &&
        r &&
        options.wordLevel !== false &&
        l.text.length + r.text.length <= 12000 &&
        Date.now() < deadline
      ) {
        const words = diffWordsWithSpace(l.text, r.text, { timeout: 12, maxEditLength: 500 });
        if (words) {
          const segments = (parts: Change[], side: 'left' | 'right'): DiffSegment[] =>
            parts
              .filter((p) => (side === 'left' ? !p.added : !p.removed))
              .map((p) => ({
                value: p.value,
                type: p.added ? 'added' : p.removed ? 'removed' : 'equal',
              }));
          l.segments = segments(words, 'left');
          r.segments = segments(words, 'right');
        } else coarse = true;
      } else if (l && r && options.wordLevel !== false) coarse = true;
      rows.push({ left: l, right: r });
    }
  }
  return { rows, added, removed, coarse };
}

/** Character-bigram Dice similarity, O(n), including repeated bigrams. */
export function similarity(a: string, b: string, ignoreWhitespace = false): number {
  const left = ignoreWhitespace ? comparable(a) : a;
  const right = ignoreWhitespace ? comparable(b) : b;
  if (left === right) return 100;
  if (left.length < 2 || right.length < 2) return 0;
  const counts = new Map<string, number>();
  for (let i = 0; i < left.length - 1; i++) {
    const key = left.slice(i, i + 2);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let matches = 0;
  for (let i = 0; i < right.length - 1; i++) {
    const key = right.slice(i, i + 2),
      count = counts.get(key) ?? 0;
    if (count > 0) {
      matches++;
      counts.set(key, count - 1);
    }
  }
  return Math.round((200 * matches) / (left.length + right.length - 2));
}
