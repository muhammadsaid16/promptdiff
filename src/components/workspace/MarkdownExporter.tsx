'use client';
import { useDeferredValue, useMemo, useState } from 'react';
import { Check, Copy, Download, FileText, ShieldCheck } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Experiment } from '@/types/experiment';
import { reportFilename, toMarkdown } from '@/lib/export';
import { copyText, downloadFile } from '@/lib/browser';
import { Button } from '@/components/ui/Button';
export function MarkdownExporter({
  experiment,
  notify,
}: {
  experiment: Experiment;
  notify: (message: string, error?: boolean) => void;
}) {
  const deferred = useDeferredValue(experiment);
  const markdown = useMemo(() => toMarkdown(deferred), [deferred]);
  const [view, setView] = useState<'preview' | 'source'>('preview');
  const [copied, setCopied] = useState(false);
  return (
    <div className="export-workspace">
      <div className="export-intro">
        <div className="tab-introduction">
          <span className="eyebrow">Take your findings with you</span>
          <h2 className="heading-5">A comparison worth keeping.</h2>
          <p>One Markdown report with your prompts, outputs, metrics, and final verdict.</p>
        </div>
        <div className="export-actions">
          <Button
            onClick={() => {
              void copyText(markdown)
                .then(() => {
                  setCopied(true);
                  notify('Markdown copied');
                  setTimeout(() => setCopied(false), 2000);
                })
                .catch(() =>
                  notify('Copy failed. Use the Markdown source view to copy manually.', true),
                );
            }}
          >
            {copied ? <Check size={15} /> : <Copy size={15} />}Copy Markdown
          </Button>
          <Button
            variant="primary"
            onClick={() =>
              downloadFile(
                markdown,
                reportFilename(experiment.title),
                'text/markdown;charset=utf-8',
              )
            }
          >
            <Download size={15} />
            Download .md
          </Button>
        </div>
      </div>
      <div className="markdown-panel">
        <div className="markdown-toolbar">
          <span>
            <FileText size={16} />
            {reportFilename(experiment.title)}
          </span>
          <div className="segmented compact">
            <button aria-pressed={view === 'preview'} onClick={() => setView('preview')}>
              Preview
            </button>
            <button aria-pressed={view === 'source'} onClick={() => setView('source')}>
              Markdown
            </button>
          </div>
        </div>
        {view === 'preview' ? (
          <article className="markdown-preview">
            <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml>
              {markdown}
            </ReactMarkdown>
          </article>
        ) : (
          <textarea
            className="markdown-source"
            aria-label="Markdown report source"
            readOnly
            value={markdown}
            spellCheck={false}
          />
        )}
      </div>
      <p className="export-privacy">
        <ShieldCheck size={14} />
        Generated on this device. Your text never leaves your browser.
      </p>
    </div>
  );
}
