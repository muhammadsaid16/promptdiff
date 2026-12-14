'use client';
import { useRef, type RefObject } from 'react';
import { AnimatePresence, motion, useIsPresent } from 'motion/react';
import { useNavigationDrawer } from '@/hooks/useNavigationDrawer';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ChevronDown,
  FlaskConical,
  GitCompareArrows,
  HardDrive,
  PanelLeftClose,
  Plus,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import type { Experiment } from '@/types/experiment';
import { effectiveWinner } from '@/lib/scoring';
import { relativeTime } from '@/lib/browser';
import { Button } from '@/components/ui/Button';

interface Props {
  experiments: Experiment[];
  selectedId: string | null;
  search: string;
  tag: string | null;
  open: boolean;
  searchRef: RefObject<HTMLInputElement | null>;
  onSearch: (value: string) => void;
  onTag: (value: string | null) => void;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onTemplates: () => void;
  onToggle: () => void;
  onDismiss: () => void;
  onExport: () => void;
  onImport: (file: File) => void;
  onReset: () => void;
}
function NavigationScrim({ onDismiss, reduced }: { onDismiss: () => void; reduced: boolean }) {
  const present = useIsPresent();
  return (
    <motion.button
      className="sidebar-scrim"
      aria-label="Close navigation"
      aria-hidden={!present}
      style={{ pointerEvents: present ? 'auto' : 'none' }}
      tabIndex={-1}
      onClick={onDismiss}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduced ? 0.12 : 0.2 }}
    />
  );
}
export function ExperimentSidebar(props: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const drawer = useNavigationDrawer(props.open, props.onDismiss);
  const tags = [...new Set(props.experiments.flatMap((e) => e.tags))].sort();
  const query = props.search.toLocaleLowerCase();
  const filtered = props.experiments.filter(
    (e) =>
      (!props.tag || e.tags.includes(props.tag)) &&
      [
        e.title,
        ...e.tags,
        e.variantA.promptText,
        e.variantA.outputText,
        e.variantB.promptText,
        e.variantB.outputText,
        e.variantA.notes ?? '',
        e.variantB.notes ?? '',
      ].some((text) => text.toLocaleLowerCase().includes(query)),
  );
  return (
    <>
      <AnimatePresence>
        {props.open && !drawer.desktop && (
          <NavigationScrim onDismiss={props.onDismiss} reduced={Boolean(drawer.reduceMotion)} />
        )}
      </AnimatePresence>
      <motion.aside
        id="experiment-navigation"
        ref={drawer.ref}
        className={`sidebar ${props.open ? 'is-open' : 'is-collapsed'}`}
        aria-label="Experiments"
        role={!drawer.desktop && props.open ? 'dialog' : undefined}
        aria-modal={!drawer.desktop && props.open ? true : undefined}
        inert={!drawer.desktop && !props.open}
        data-mobile={!drawer.desktop}
        style={{ x: drawer.x, opacity: drawer.opacity }}
        drag={!drawer.desktop && props.open ? 'x' : false}
        dragControls={drawer.controls}
        dragListener={false}
        dragMomentum={false}
        dragConstraints={{ left: -(drawer.ref.current?.offsetWidth ?? 260), right: 0 }}
        dragElastic={0.06}
        onDragEnd={drawer.release}
      >
        <div className="brand-row">
          <div className="brand-mark">
            <GitCompareArrows size={22} />
          </div>
          <div className="brand-name">
            PromptDiff<span>STUDIO</span>
          </div>
          <Button
            className="collapse-button"
            variant="ghost"
            aria-label={drawer.desktop ? 'Collapse sidebar' : 'Close sidebar'}
            onClick={drawer.desktop ? props.onToggle : props.onDismiss}
          >
            <PanelLeftClose size={17} />
          </Button>
        </div>
        <div className="drawer-grip" aria-hidden="true" onPointerDown={drawer.start}>
          <span /> Swipe left to close
        </div>
        <div className="sidebar-content">
          <div className="new-experiment">
            <Button variant="primary" onClick={props.onCreate}>
              <Plus size={17} />
              New experiment
            </Button>
            <Button
              variant="primary"
              aria-label="Open templates"
              title="Start from a template"
              onClick={props.onTemplates}
            >
              <ChevronDown size={16} />
            </Button>
          </div>
          <label className="search-box">
            <Search size={16} />
            <input
              ref={props.searchRef}
              value={props.search}
              onChange={(e) => props.onSearch(e.target.value)}
              placeholder="Search experiments"
              aria-label="Search experiments"
            />
            <kbd>⌘ K</kbd>
          </label>
          <div className="sidebar-section-label">
            <span>Workspace</span>
            <span>{props.experiments.length}</span>
          </div>
          <button
            className={`all-experiments ${props.tag === null ? 'active' : ''}`}
            onClick={() => props.onTag(null)}
          >
            <FlaskConical size={16} />
            <span>All experiments</span>
            <span className="count">{props.experiments.length}</span>
          </button>
          {tags.length > 0 && (
            <div className="filter-tags" aria-label="Filter by tag">
              {tags.map((tag) => (
                <button
                  className={`tag-filter ${props.tag === tag ? 'selected' : ''}`}
                  aria-pressed={props.tag === tag}
                  key={tag}
                  onClick={() => props.onTag(props.tag === tag ? null : tag)}
                >
                  <span>#</span>
                  {tag}
                </button>
              ))}
            </div>
          )}
          <div className="sidebar-section-label experiments-label">
            <span>{query || props.tag ? 'Results' : 'Recent experiments'}</span>
            <span>{filtered.length}</span>
          </div>
          <nav className="experiment-list" aria-label="Saved experiments">
            {filtered.map((e) => {
              const winner = effectiveWinner(e);
              return (
                <button
                  key={e.id}
                  className={`experiment-item ${props.selectedId === e.id ? 'selected' : ''}`}
                  onClick={() => props.onSelect(e.id)}
                  aria-current={props.selectedId === e.id ? 'page' : undefined}
                >
                  <div className="experiment-item-heading">
                    <GitCompareArrows size={15} />
                    <span>{e.title || 'Untitled experiment'}</span>
                  </div>
                  <div className="experiment-meta">
                    <span>{relativeTime(e.updatedAt)}</span>
                    {winner && (
                      <span className={`winner-badge winner-${winner}`}>
                        {winner === 'tie' ? 'Tie' : `${winner} wins`}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
            {filtered.length === 0 && (
              <div className="sidebar-empty">
                <Search size={22} />
                <p>No matching experiments.</p>
                <Button
                  variant="ghost"
                  onClick={() => {
                    props.onSearch('');
                    props.onTag(null);
                  }}
                >
                  Clear filters <X size={14} />
                </Button>
              </div>
            )}
          </nav>
        </div>
        <div className="sidebar-bottom">
          <div className="local-note">
            <HardDrive size={16} />
            <div>
              <strong>Your workspace. Your device.</strong>
              <span>No cloud backup. Export regularly.</span>
            </div>
          </div>
          <div className="utility-buttons">
            <Button variant="ghost" onClick={props.onExport}>
              <ArrowDownToLine size={15} />
              Export all
            </Button>
            <Button variant="ghost" onClick={() => fileRef.current?.click()}>
              <ArrowUpFromLine size={15} />
              Import
            </Button>
          </div>
          <Button className="reset-demo" variant="ghost" onClick={props.onReset}>
            <RotateCcw size={13} />
            Reset demo data
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            hidden
            aria-label="Import JSON archive"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) props.onImport(file);
              e.target.value = '';
            }}
          />
        </div>
      </motion.aside>
    </>
  );
}
