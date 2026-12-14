'use client';
import { useId, useState } from 'react';
import { LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { interfaceSpring } from '@/components/ui/motion';
import { Check, CircleAlert, FileDown, GitCompareArrows, ListChecks, Plus, X } from 'lucide-react';
import type { Experiment, WorkspaceTab } from '@/types/experiment';
import type { SaveStatus } from '@/hooks/useExperiment';
import { Button } from '@/components/ui/Button';
interface Props {
  experiment: Experiment;
  tab: WorkspaceTab;
  status: SaveStatus;
  onTab: (tab: WorkspaceTab) => void;
  onUpdate: (patch: Partial<Experiment>) => void;
  onRetry: () => void;
}
export function WorkspaceHeader({ experiment, tab, status, onTab, onUpdate, onRetry }: Props) {
  const [addingTag, setAddingTag] = useState(false);
  const [tag, setTag] = useState('');
  const group = useId();
  const reduceMotion = useReducedMotion();
  function addTag() {
    const next = tag.trim().replace(/^#/u, '');
    if (next && !experiment.tags.includes(next) && experiment.tags.length < 50)
      onUpdate({ tags: [...experiment.tags, next] });
    setTag('');
    setAddingTag(false);
  }
  const tabs = [
    { id: 'compare', label: 'Compare & diff', Icon: GitCompareArrows },
    { id: 'rubric', label: 'Rubric evaluation', Icon: ListChecks },
    { id: 'export', label: 'Export report', Icon: FileDown },
  ] as const;
  return (
    <>
      <h1 className="sr-only">{experiment.title || 'Untitled experiment'}</h1>
      <div className="workspace-heading">
        <div className="workspace-title-group">
          <span className="eyebrow">Experiment workspace</span>
          <input
            className="experiment-title"
            aria-label="Experiment title"
            maxLength={300}
            value={experiment.title}
            onChange={(e) => onUpdate({ title: e.target.value })}
            placeholder="Untitled experiment"
          />
          <div className="tag-editor">
            {experiment.tags.map((t) => (
              <span className="tag" key={t}>
                <span className="hash">#</span>
                {t}
                <button
                  aria-label={`Remove tag ${t}`}
                  onClick={() => onUpdate({ tags: experiment.tags.filter((tag) => tag !== t) })}
                >
                  <X size={12} />
                </button>
              </span>
            ))}
            {addingTag ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  addTag();
                }}
              >
                <input
                  autoFocus
                  aria-label="New tag"
                  maxLength={50}
                  value={tag}
                  onChange={(e) => setTag(e.target.value)}
                  onBlur={addTag}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setAddingTag(false);
                      setTag('');
                    }
                  }}
                  placeholder="Tag + Enter"
                />
              </form>
            ) : (
              <button
                className="add-tag"
                onClick={() => setAddingTag(true)}
                disabled={experiment.tags.length >= 50}
              >
                <Plus size={12} />
                Add tag
              </button>
            )}
          </div>
        </div>
        <div className={`save-status ${status}`} role="status">
          {status === 'saved' ? (
            <Check size={14} />
          ) : status === 'error' || status === 'conflict' ? (
            <CircleAlert size={14} />
          ) : (
            <span className="save-dot" />
          )}
          <span>
            {status === 'saved' ? 'Saved locally' : status === 'saving' ? 'Saving…' : 'Not saved'}
          </span>
          {(status === 'error' || status === 'conflict') && (
            <Button variant="ghost" onClick={onRetry}>
              Retry
            </Button>
          )}
        </div>
      </div>
      <LayoutGroup id={group}>
        <div className="workspace-tabs" role="tablist" aria-label="Workspace views">
          {tabs.map(({ id, label, Icon }) => (
            <button
              key={id}
              id={`tab-${id}`}
              role="tab"
              aria-selected={tab === id}
              aria-controls={`panel-${id}`}
              tabIndex={tab === id ? 0 : -1}
              onClick={() => onTab(id)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                  e.preventDefault();
                  const index = tabs.findIndex((t) => t.id === tab);
                  const next = tabs[(index + (e.key === 'ArrowRight' ? 1 : 2)) % 3].id;
                  onTab(next);
                  document.getElementById(`tab-${next}`)?.focus();
                }
              }}
            >
              <Icon size={16} />
              {label}
              {tab === id && (
                <motion.span
                  aria-hidden="true"
                  className="tab-indicator"
                  layoutId="active-tab"
                  transition={reduceMotion ? { duration: 0 } : interfaceSpring}
                />
              )}
            </button>
          ))}
        </div>
      </LayoutGroup>
    </>
  );
}
