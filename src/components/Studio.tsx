'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Check,
  ChevronRight,
  CircleAlert,
  FlaskConical,
  GitCompareArrows,
  Keyboard,
  PanelLeft,
  ShieldCheck,
  X,
} from 'lucide-react';
import { db, resetDemoData, seedIfEmpty } from '@/lib/db';
import { createExperiment, type TemplateId } from '@/lib/templates';
import { MAX_IMPORT_BYTES, parseImport, serializeJSON } from '@/lib/export';
import { downloadFile } from '@/lib/browser';
import { enqueueWrite, waitForWrites } from '@/lib/persistence';
import { ExperimentSidebar } from './sidebar/ExperimentSidebar';
import { TemplateModal } from './sidebar/TemplateModal';
import { ExperimentWorkspace } from './workspace/ExperimentWorkspace';
import { Button } from './ui/Button';
import { ConfirmDialog } from './ui/ConfirmDialog';

export function Studio() {
  const [ready, setReady] = useState(false),
    [storageError, setStorageError] = useState(false);
  const [storageAttempt, setStorageAttempt] = useState(0);
  const live = useLiveQuery(
    () =>
      db.experiments
        .orderBy('updatedAt')
        .reverse()
        .toArray()
        .then((data) => ({ data, failed: false }))
        .catch(() => ({ data: [], failed: true })),
    [storageAttempt],
    { data: [], failed: false },
  );
  const experiments = live.data;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState(''),
    [tag, setTag] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false),
    [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false),
    [resetOpen, setResetOpen] = useState(false),
    [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [toast, setToast] = useState<{ message: string; error: boolean; id: number } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const notify = useCallback(
    (message: string, error = false) => setToast({ message, error, id: Date.now() }),
    [],
  );
  const initialize = useCallback(() => {
    setStorageError(false);
    void db
      .open()
      .then(() => seedIfEmpty())
      .then(() => {
        setReady(true);
        setStorageAttempt((n) => n + 1);
      })
      .catch(() => setStorageError(true));
  }, []);
  useEffect(initialize, [initialize]);
  useEffect(() => {
    if (!toast || toast.error) return;
    const timer = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setDesktopCollapsed(false);
        setSidebarOpen(true);
        setTimeout(() => searchRef.current?.focus(), 0);
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);
  const active = experiments.find((e) => e.id === selectedId) ?? experiments[0];
  async function create(template: TemplateId = 'blank') {
    try {
      const experiment = createExperiment(template);
      await enqueueWrite(() => db.experiments.add(experiment));
      setSelectedId(experiment.id);
      setTemplateOpen(false);
      setSidebarOpen(false);
      setSearch('');
      setTag(null);
      notify(template === 'blank' ? 'Experiment created' : 'Experiment created from template');
    } catch {
      notify('Could not create an experiment. Check that browser storage is available.', true);
    }
  }
  async function importFile(file: File) {
    try {
      if (file.size > MAX_IMPORT_BYTES)
        throw new Error('This file is over 20 MB. Choose a smaller archive.');
      const imported = parseImport(await file.text());
      const ids = new Set(await db.experiments.toCollection().primaryKeys());
      const copies = imported.map((e) => ({
        ...e,
        id: ids.has(e.id) ? crypto.randomUUID() : e.id,
      }));
      await enqueueWrite(() =>
        db.transaction('rw', db.experiments, () => db.experiments.bulkAdd(copies)),
      );
      setSelectedId(copies[0].id);
      setSidebarOpen(false);
      setSearch('');
      setTag(null);
      notify(
        `Imported ${copies.length} experiment${copies.length === 1 ? '' : 's'}. Existing experiments were preserved.`,
      );
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Import failed. No data was changed.', true);
    }
  }
  function toggleSidebar() {
    if (window.matchMedia('(min-width: 1024px)').matches) setDesktopCollapsed((v) => !v);
    else setSidebarOpen((v) => !v);
  }
  return (
    <div className={`app-shell ${desktopCollapsed ? 'sidebar-hidden' : ''}`}>
      <ExperimentSidebar
        experiments={experiments}
        selectedId={active?.id ?? null}
        search={search}
        tag={tag}
        open={sidebarOpen}
        searchRef={searchRef}
        onSearch={setSearch}
        onTag={setTag}
        onSelect={(id) => {
          setSelectedId(id);
          setSidebarOpen(false);
        }}
        onCreate={() => {
          void create();
        }}
        onTemplates={() => setTemplateOpen(true)}
        onToggle={toggleSidebar}
        onExport={() => {
          void waitForWrites()
            .then(() => db.experiments.toArray())
            .then((all) => {
              downloadFile(serializeJSON(all), 'promptdiff-archive.json', 'application/json');
              notify(`Exported ${all.length} experiments`);
            })
            .catch(() => notify('Export failed. Browser storage could not be read.', true));
        }}
        onImport={(file) => {
          void importFile(file);
        }}
        onReset={() => setResetOpen(true)}
      />
      <div className="main-column">
        <header className="topbar">
          <div className="breadcrumb">
            <Button
              className="open-sidebar"
              variant="ghost"
              aria-label="Open sidebar"
              onClick={toggleSidebar}
            >
              <PanelLeft size={18} />
            </Button>
            <span className="breadcrumb-workspace">
              <FlaskConical size={15} />
              Workspace
            </span>
            <ChevronRight size={14} />
            <span>Experiments</span>
          </div>
          <div className="topbar-right">
            <span className="privacy-badge">
              <ShieldCheck size={14} />
              100% local
            </span>
            <Button
              variant="ghost"
              className="shortcuts-button"
              aria-label="Keyboard shortcuts"
              onClick={() => setShortcutsOpen(true)}
            >
              <Keyboard size={17} />
              <span>Shortcuts</span>
            </Button>
          </div>
        </header>
        <main id="main-content">
          {storageError || live.failed ? (
            <div className="storage-error">
              <CircleAlert size={32} />
              <h1 className="heading-5">Local storage is unavailable</h1>
              <p>
                PromptDiff needs IndexedDB to save your work. Enable site storage in your browser,
                then retry.
              </p>
              <Button onClick={initialize}>Retry local storage</Button>
            </div>
          ) : !ready || !active ? (
            <div
              className="workspace loading-workspace"
              aria-label="Loading local workspace"
              aria-busy="true"
            >
              <div className="skeleton skeleton-title" />
              <div className="skeleton skeleton-tabs" />
              <div className="skeleton skeleton-metrics" />
              <div className="skeleton skeleton-editors" />
            </div>
          ) : (
            <ExperimentWorkspace key={active.id} initial={active} notify={notify} />
          )}
        </main>
        <footer className="app-footer">
          <span>
            <GitCompareArrows size={14} />
            PromptDiff Studio<span className="version">v1.0</span>
          </span>
          <span>Small changes. Better prompts.</span>
        </footer>
      </div>
      {templateOpen && (
        <TemplateModal
          onSelect={(id) => {
            void create(id);
          }}
          onClose={() => setTemplateOpen(false)}
        />
      )}
      {resetOpen && (
        <ConfirmDialog
          title="Restore the demo experiments?"
          description="The two sample experiments will return to their original text and scores. Your other experiments are preserved."
          confirmLabel="Reset demo data"
          onClose={() => setResetOpen(false)}
          onConfirm={() => {
            void enqueueWrite(() => resetDemoData())
              .then(() => {
                setResetOpen(false);
                notify('The two demo experiments were restored');
              })
              .catch(() => notify('Could not reset demo data. Please try again.', true));
          }}
        />
      )}
      {shortcutsOpen && (
        <ConfirmDialog
          title="Keyboard shortcuts"
          description="Ctrl / Cmd + K: focus experiment search. Ctrl / Cmd + Enter: show or hide the diff preview. Alt + S: swap variants, scores, and verdict. Use arrow keys to switch workspace tabs or resize the editors."
          confirmLabel="Got it"
          onConfirm={() => setShortcutsOpen(false)}
          onClose={() => setShortcutsOpen(false)}
        />
      )}
      {toast && (
        <div
          className={`toast ${toast.error ? 'toast-error' : ''}`}
          role={toast.error ? 'alert' : 'status'}
        >
          {toast.error ? <CircleAlert size={18} /> : <Check size={18} />}
          <span>{toast.message}</span>
          <Button variant="ghost" aria-label="Dismiss notification" onClick={() => setToast(null)}>
            <X size={16} />
          </Button>
        </div>
      )}
    </div>
  );
}
