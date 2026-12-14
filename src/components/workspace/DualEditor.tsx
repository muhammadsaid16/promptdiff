'use client';
import { MAX_TEXT_LENGTH } from '@/lib/limits';
import { useRef, useState, type UIEvent } from 'react';
import { ArrowLeftRight, Copy, Eraser, GripHorizontal } from 'lucide-react';
import type { ComparisonTarget, Experiment, VariantData } from '@/types/experiment';
import { Button } from '@/components/ui/Button';
import { copyText } from '@/lib/browser';
import { getMetrics } from '@/lib/metrics';
interface Props {
  experiment: Experiment;
  target: ComparisonTarget;
  onVariant: (side: 'A' | 'B', patch: Partial<VariantData>) => void;
  onSwap: () => void;
  notify: (message: string, error?: boolean) => void;
  onClear: (side: 'A' | 'B') => void;
}
export function DualEditor({ experiment, target, onVariant, onSwap, notify, onClear }: Props) {
  const editors = useRef<(HTMLTextAreaElement | null)[]>([]);
  const gutters = useRef<(HTMLPreElement | null)[]>([]);
  const [height, setHeight] = useState(310);
  const [resizing, setResizing] = useState(false);
  const expectedScroll = useRef<({ top: number; left: number } | null)[]>([null, null]);
  function sync(e: UIEvent<HTMLTextAreaElement>, index: number) {
    const source = e.currentTarget;
    const gutter = gutters.current[index];
    if (gutter) gutter.style.transform = `translateY(-${source.scrollTop}px)`;
    const expected = expectedScroll.current[index];
    expectedScroll.current[index] = null;
    if (
      expected &&
      Math.abs(source.scrollTop - expected.top) < 2 &&
      Math.abs(source.scrollLeft - expected.left) < 2
    )
      return;
    const other = editors.current[1 - index];
    if (!other) return;
    const fraction = source.scrollTop / Math.max(1, source.scrollHeight - source.clientHeight);
    const top = fraction * Math.max(0, other.scrollHeight - other.clientHeight);
    const left = Math.min(source.scrollLeft, Math.max(0, other.scrollWidth - other.clientWidth));
    if (Math.abs(other.scrollTop - top) > 1 || Math.abs(other.scrollLeft - left) > 1) {
      other.scrollTop = top;
      other.scrollLeft = left;
      expectedScroll.current[1 - index] = { top: other.scrollTop, left: other.scrollLeft };
    }
  }
  return (
    <section aria-label="Variant editors" className="editors-section">
      <div className="section-heading">
        <h2 className="title-4">The two sides of your next iteration</h2>
        <Button variant="ghost" onClick={onSwap} title="Alt + S">
          <ArrowLeftRight size={14} />
          Swap variants
        </Button>
      </div>
      <div className="editor-grid">
        {(['A', 'B'] as const).map((side, index) => {
          const variant = side === 'A' ? experiment.variantA : experiment.variantB;
          const value = variant[target],
            metrics = getMetrics(value);
          return (
            <article className={`editor-panel editor-${side.toLowerCase()}`} key={side}>
              <div className="editor-header">
                <span className={`variant-badge ${side.toLowerCase()}`}>{side}</span>
                <input
                  aria-label={`Variant ${side} title`}
                  maxLength={200}
                  value={variant.title}
                  onChange={(e) => onVariant(side, { title: e.target.value })}
                />
                <div className="editor-actions">
                  <Button
                    variant="ghost"
                    title={`Copy variant ${side}`}
                    aria-label={`Copy variant ${side}`}
                    onClick={() => {
                      void copyText(value)
                        .then(() => notify(`Variant ${side} copied`))
                        .catch(() =>
                          notify('Copy failed. Select the editor text and copy manually.', true),
                        );
                    }}
                  >
                    <Copy size={14} />
                  </Button>
                  <Button
                    variant="ghost"
                    title={`Clear variant ${side}`}
                    aria-label={`Clear variant ${side}`}
                    disabled={!value}
                    onClick={() => onClear(side)}
                  >
                    <Eraser size={14} />
                  </Button>
                </div>
              </div>
              <div className="editor-body" style={{ height }}>
                <div className="line-number-viewport" aria-hidden="true">
                  <pre
                    ref={(el) => {
                      gutters.current[index] = el;
                    }}
                  >
                    {Array.from({ length: Math.max(1, metrics.lines) }, (_, i) => i + 1).join('\n')}
                  </pre>
                </div>
                <textarea
                  maxLength={MAX_TEXT_LENGTH}
                  ref={(el) => {
                    editors.current[index] = el;
                  }}
                  aria-label={`Variant ${side} ${target === 'promptText' ? 'prompt' : 'output'}`}
                  spellCheck={false}
                  value={value}
                  placeholder={
                    target === 'promptText'
                      ? 'Write or paste a prompt to compare…'
                      : 'Paste an LLM output or draft to compare…'
                  }
                  onScroll={(e) => sync(e, index)}
                  onChange={(e) => onVariant(side, { [target]: e.target.value })}
                  wrap="off"
                />
              </div>
              <div className="editor-footer">
                <span title="New text is limited to 1,000,000 characters per field">
                  Plain text · {metrics.characters.toLocaleString()} / 1,000,000 chars
                </span>
                <span>
                  {metrics.words} words<span className="footer-separator">·</span>~{metrics.tokens}{' '}
                  tokens
                </span>
              </div>
            </article>
          );
        })}
      </div>
      <div
        className="resize-handle"
        data-resizing={resizing}
        role="separator"
        aria-label="Resize both editors"
        aria-orientation="horizontal"
        aria-valuemin={160}
        aria-valuemax={900}
        aria-valuenow={height}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            setHeight((h) => Math.max(160, Math.min(900, h + (e.key === 'ArrowDown' ? 24 : -24))));
          }
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          setResizing(true);
          e.currentTarget.setPointerCapture(e.pointerId);
          e.currentTarget.dataset.startY = String(e.clientY);
          e.currentTarget.dataset.startHeight = String(height);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId))
            setHeight(
              Math.max(
                160,
                Math.min(
                  900,
                  Number(e.currentTarget.dataset.startHeight) +
                    e.clientY -
                    Number(e.currentTarget.dataset.startY),
                ),
              ),
            );
        }}
        onPointerUp={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId))
            e.currentTarget.releasePointerCapture(e.pointerId);
          setResizing(false);
        }}
        onPointerCancel={() => setResizing(false)}
        onLostPointerCapture={() => setResizing(false)}
      >
        <GripHorizontal size={18} />
      </div>
    </section>
  );
}
