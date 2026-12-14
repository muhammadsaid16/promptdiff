'use client';
import { useCallback, useDeferredValue, useEffect, useState } from 'react';
import { ArrowDownToLine, Code2, Eye, EyeOff, FileText } from 'lucide-react';
import type { ComparisonTarget, Experiment, VariantData, WorkspaceTab } from '@/types/experiment';
import { useExperiment } from '@/hooks/useExperiment';
import { WorkspaceHeader } from './WorkspaceHeader';
import { MetricsBar } from './MetricsBar';
import { DualEditor } from './DualEditor';
import { DiffViewer } from './DiffViewer';
import { RubricEvaluator } from './RubricEvaluator';
import { MarkdownExporter } from './MarkdownExporter';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { downloadFile } from '@/lib/browser';
import { reportFilename, toMarkdown } from '@/lib/export';

export function ExperimentWorkspace({
  initial,
  notify,
}: {
  initial: Experiment;
  notify: (message: string, error?: boolean) => void;
}) {
  const onError = useCallback((message: string) => notify(message, true), [notify]);
  const { experiment, update, status, retry } = useExperiment(initial, onError);
  const [tab, setTab] = useState<WorkspaceTab>('compare');
  const [target, setTarget] = useState<ComparisonTarget>('promptText');
  const [showDiff, setShowDiff] = useState(true);
  const [ignoreWhitespace, setIgnoreWhitespace] = useState(false);
  const [wordLevel, setWordLevel] = useState(true);
  const [clearSide, setClearSide] = useState<'A' | 'B' | null>(null);
  const deferred = useDeferredValue(experiment);
  const a = deferred.variantA[target],
    b = deferred.variantB[target];
  const swap = useCallback(() => {
    update((previous) => ({
      variantA: previous.variantB,
      variantB: previous.variantA,
      criteria: previous.criteria.map((c) => ({ ...c, scoreA: c.scoreB, scoreB: c.scoreA })),
      winner: previous.winner === 'A' ? 'B' : previous.winner === 'B' ? 'A' : previous.winner,
    }));
    notify('Variants and their scores swapped');
  }, [update, notify]);
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (e.altKey && e.code === 'KeyS') {
        e.preventDefault();
        swap();
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        setTab('compare');
        setShowDiff((show) => !show);
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [swap]);
  function updateVariant(side: 'A' | 'B', patch: Partial<VariantData>) {
    const key = side === 'A' ? 'variantA' : 'variantB';
    update((previous) => ({ [key]: { ...previous[key], ...patch } }));
  }
  return (
    <div className="workspace">
      <WorkspaceHeader
        experiment={experiment}
        tab={tab}
        status={status}
        onTab={setTab}
        onUpdate={update}
        onRetry={retry}
      />
      <div id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === 'compare' && (
          <div className="compare-workspace">
            <div className="comparison-toolbar">
              <div className="segmented target-toggle" aria-label="Comparison target">
                <button
                  aria-pressed={target === 'promptText'}
                  onClick={() => setTarget('promptText')}
                >
                  <Code2 size={15} />
                  Prompt text
                </button>
                <button
                  aria-pressed={target === 'outputText'}
                  onClick={() => setTarget('outputText')}
                >
                  <FileText size={15} />
                  Output text
                </button>
              </div>
              <div className="comparison-actions">
                <Button
                  variant="ghost"
                  onClick={() => setShowDiff((show) => !show)}
                  title="Ctrl / Cmd + Enter"
                >
                  {showDiff ? <Eye size={15} /> : <EyeOff size={15} />}
                  <span>{showDiff ? 'Hide diff' : 'Show diff'}</span>
                </Button>
                <Button
                  onClick={() =>
                    downloadFile(
                      toMarkdown(experiment),
                      reportFilename(experiment.title),
                      'text/markdown;charset=utf-8',
                    )
                  }
                >
                  <ArrowDownToLine size={15} />
                  <span>Export report</span>
                </Button>
              </div>
            </div>
            <MetricsBar a={a} b={b} ignoreWhitespace={ignoreWhitespace} />
            <DualEditor
              experiment={experiment}
              target={target}
              onVariant={updateVariant}
              onSwap={swap}
              notify={notify}
              onClear={setClearSide}
            />
            {showDiff && (
              <DiffViewer
                a={a}
                b={b}
                ignoreWhitespace={ignoreWhitespace}
                wordLevel={wordLevel}
                onWhitespace={setIgnoreWhitespace}
                onWordLevel={setWordLevel}
              />
            )}
            <div className="workspace-footnote">
              <span>
                <span className="status-dot" />
                All processing happens in your browser
              </span>
              <span>Tokens are estimated at ~4 characters per token</span>
            </div>
          </div>
        )}
        {tab === 'rubric' && <RubricEvaluator experiment={experiment} onUpdate={update} />}
        {tab === 'export' && <MarkdownExporter experiment={experiment} notify={notify} />}
      </div>
      {clearSide && (
        <ConfirmDialog
          title={`Clear variant ${clearSide} ${target === 'promptText' ? 'prompt' : 'output'}?`}
          description="This removes the text from this editor. The other comparison target and rubric stay saved."
          confirmLabel="Clear text"
          onClose={() => setClearSide(null)}
          onConfirm={() => {
            updateVariant(clearSide, { [target]: '' });
            setClearSide(null);
            notify('Editor cleared');
          }}
        />
      )}
    </div>
  );
}
