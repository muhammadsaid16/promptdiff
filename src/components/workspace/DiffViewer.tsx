'use client';
import { useMemo, useState } from 'react';
import { Check, ChevronDown, Columns2, Rows3, GitCompareArrows } from 'lucide-react';
import { createDiff, type DiffCell } from '@/lib/diff';
import { Button } from '@/components/ui/Button';
interface Props {
  a: string;
  b: string;
  ignoreWhitespace: boolean;
  wordLevel: boolean;
  onWhitespace: (checked: boolean) => void;
  onWordLevel: (checked: boolean) => void;
}
export function DiffViewer({
  a,
  b,
  ignoreWhitespace,
  wordLevel,
  onWhitespace,
  onWordLevel,
}: Props) {
  const [view, setView] = useState<'split' | 'unified'>('split');
  const [limit, setLimit] = useState(300);
  const result = useMemo(
    () => createDiff(a, b, { ignoreWhitespace, wordLevel }),
    [a, b, ignoreWhitespace, wordLevel],
  );
  const rows = result.rows.slice(0, limit);
  const renderCell = (cell: DiffCell | null, side: 'left' | 'right') => (
    <div
      className={`diff-cell ${!cell ? 'diff-empty' : cell.changed ? (side === 'left' ? 'line-removed' : 'line-added') : ''}`}
    >
      <span className="diff-number">{cell?.number}</span>
      <span
        className="diff-sign"
        aria-label={cell?.changed ? (side === 'left' ? 'Removed' : 'Added') : undefined}
      >
        {cell?.changed ? (side === 'left' ? '−' : '+') : ' '}
      </span>
      <code>
        {cell?.segments.map((segment, index) => (
          <span key={index} className={wordLevel ? `segment-${segment.type}` : undefined}>
            {segment.value}
          </span>
        )) ?? ' '}
      </code>
    </div>
  );
  return (
    <section className="diff-panel" aria-label="Diff visualization">
      <div className="diff-heading">
        <div className="diff-heading-title">
          <GitCompareArrows size={16} />
          <h2 className="title-4">Diff preview</h2>
          <span className="diff-count added">+{result.added}</span>
          <span className="diff-count removed">−{result.removed}</span>
        </div>
        <div className="segmented compact" aria-label="Diff layout">
          <button aria-pressed={view === 'split'} onClick={() => setView('split')}>
            <Columns2 size={14} />
            Split
          </button>
          <button aria-pressed={view === 'unified'} onClick={() => setView('unified')}>
            <Rows3 size={14} />
            Unified
          </button>
        </div>
      </div>
      <div className="diff-options">
        <div className="diff-legend">
          <span>
            <i className="legend-block removed" />
            Removed
          </span>
          <span>
            <i className="legend-block added" />
            Added
          </span>
        </div>
        <div className="checkboxes">
          <label>
            <input
              type="checkbox"
              checked={ignoreWhitespace}
              onChange={(e) => onWhitespace(e.target.checked)}
            />
            Ignore whitespace
          </label>
          <label>
            <input
              type="checkbox"
              checked={wordLevel}
              onChange={(e) => onWordLevel(e.target.checked)}
            />
            Word highlights
          </label>
        </div>
      </div>
      {a === '' && b === '' ? (
        <div className="diff-empty-state">
          <GitCompareArrows size={26} />
          <strong>Every iteration starts somewhere.</strong>
          <p>Add text to either variant to see your changes here.</p>
        </div>
      ) : (
        <>
          <div className={`diff-table ${view}`}>
            <div className="diff-file-heading">
              <span>
                Variant A <small>original</small>
              </span>
              {view === 'split' && (
                <span>
                  Variant B <small>modified</small>
                </span>
              )}
              {view === 'unified' && <span>→ Variant B</span>}
            </div>
            <div className="diff-lines">
              {rows.map((row, index) =>
                view === 'split' ? (
                  <div key={index} className="diff-split-row">
                    {renderCell(row.left, 'left')}
                    {renderCell(row.right, 'right')}
                  </div>
                ) : (
                  <div key={index} className="diff-unified-row">
                    {row.left?.changed || row.right?.changed ? (
                      <>
                        {row.left && renderCell(row.left, 'left')}
                        {row.right && renderCell(row.right, 'right')}
                      </>
                    ) : (
                      renderCell(row.right, 'right')
                    )}
                  </div>
                ),
              )}
            </div>
          </div>
          {result.added === 0 && result.removed === 0 && (
            <div className="diff-identical">
              <Check size={14} />
              No differences{ignoreWhitespace ? ' with whitespace ignored' : ''}.
            </div>
          )}
          {result.rows.length > limit && (
            <Button className="show-more" variant="ghost" onClick={() => setLimit((n) => n + 300)}>
              <ChevronDown size={15} />
              Show next {Math.min(300, result.rows.length - limit)} lines (
              {result.rows.length - limit} remaining)
            </Button>
          )}
          {result.coarse && (
            <p className="diff-limit-note">
              Large changes use line highlights to keep the comparison responsive.
            </p>
          )}
        </>
      )}
      <div className="diff-bottom">
        <span>Changes are calculated locally</span>
        <span>{result.added + result.removed} changed lines</span>
      </div>
    </section>
  );
}
