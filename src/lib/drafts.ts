import type { Experiment } from '@/types/experiment';
import {
  db,
  saveExperiment,
  SaveConflictError,
  type StoredExperiment,
  type PromptDiffDatabase,
} from './db';
import { enqueueWrite } from './persistence';
import { mergeExperiments } from './merge';
import { validateExperiment } from './export';
import { MAX_TEXT_LENGTH } from './limits';

export type SaveStatus = 'saved' | 'saving' | 'error' | 'conflict';
export interface DraftSnapshot {
  base: StoredExperiment;
  experiment: Experiment;
  status: SaveStatus;
  message: string;
  conflicts: string[];
  recoveryAvailable: boolean;
}
export interface DraftSummary {
  id: string;
  title: string;
  status: SaveStatus;
}
const sessions = new Map<string, ExperimentSession>();
const globalListeners = new Set<() => void>();
const emptySummaries: DraftSummary[] = [];
let summaries = emptySummaries;
const prefix = 'promptdiff:recovery:';
function publishGlobal() {
  summaries = [...sessions.values()]
    .filter((session) => session.getSnapshot().status !== 'saved')
    .map((session) => {
      const state = session.getSnapshot();
      return { id: state.experiment.id, title: state.experiment.title, status: state.status };
    });
  globalListeners.forEach((listener) => listener());
}
export const refreshDraftSummaries = publishGlobal;
export function subscribeDrafts(listener: () => void) {
  globalListeners.add(listener);
  return () => {
    globalListeners.delete(listener);
  };
}
export const getDraftSummaries = () => summaries;
export const getServerDraftSummaries = () => emptySummaries;

/** A session outlives its editor, so navigation cannot throw away a failed save. */
export class ExperimentSession {
  private state: DraftSnapshot;
  private listeners = new Set<() => void>();
  private running = false;
  private version = 0;
  constructor(
    initial: StoredExperiment,
    private database: PromptDiffDatabase = db,
    restore = true,
  ) {
    this.state = {
      base: initial,
      experiment: initial,
      status: 'saved',
      message: '',
      conflicts: [],
      recoveryAvailable: true,
    };
    if (restore && typeof window !== 'undefined') {
      try {
        const raw: unknown = JSON.parse(sessionStorage.getItem(prefix + initial.id) ?? 'null');
        if (typeof raw === 'object' && raw !== null && 'base' in raw && 'draft' in raw) {
          const base = validateExperiment(raw.base),
            draft = validateExperiment(raw.draft);
          if (base.id === initial.id && draft.id === initial.id)
            this.state = {
              ...this.state,
              base,
              experiment: draft,
              status: 'error',
              message: 'An unsaved draft was recovered from this tab. Retry saving or export it.',
            };
        }
      } catch {
        this.state.recoveryAvailable = false;
      }
    }
  }
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private publish(patch: Partial<DraftSnapshot>, journal = true) {
    this.state = { ...this.state, ...patch };
    if (journal && typeof window !== 'undefined') {
      try {
        if (this.state.status === 'saved')
          sessionStorage.removeItem(prefix + this.state.experiment.id);
        else
          sessionStorage.setItem(
            prefix + this.state.experiment.id,
            JSON.stringify({ base: this.state.base, draft: this.state.experiment }),
          );
        this.state = { ...this.state, recoveryAvailable: true };
      } catch {
        this.state = { ...this.state, recoveryAvailable: false };
      }
    }
    this.listeners.forEach((listener) => listener());
    publishGlobal();
  }
  acceptRemote(initial: StoredExperiment) {
    if (this.state.status === 'saved' && initial.updatedAt > this.state.base.updatedAt)
      this.publish({ base: initial, experiment: initial });
  }
  update = (patch: Partial<Experiment> | ((previous: Experiment) => Partial<Experiment>)) => {
    const previous = this.state.experiment;
    const experiment = { ...previous, ...(typeof patch === 'function' ? patch(previous) : patch) };
    for (const side of ['variantA', 'variantB'] as const) {
      for (const field of ['promptText', 'outputText', 'notes'] as const) {
        const value = experiment[side][field] ?? '',
          before = previous[side][field] ?? '';
        if (value.length > MAX_TEXT_LENGTH && value !== before && value.length >= before.length) {
          this.publish(
            {
              message:
                'New text is limited to 1,000,000 characters per field. Shorten it before saving.',
            },
            false,
          );
          return;
        }
      }
    }
    this.version++;
    const blocked = this.state.status === 'error' || this.state.status === 'conflict';
    this.publish({
      experiment,
      status: blocked ? this.state.status : 'saving',
      message: blocked ? this.state.message : '',
    });
    if (!blocked) void this.pump();
  };
  retry = () => {
    this.publish({ status: 'saving', message: '', conflicts: [] });
    void this.pump();
  };
  private async pump() {
    if (this.running) return;
    this.running = true;
    try {
      while (this.state.status === 'saving') {
        const captured = this.state,
          version = this.version;
        try {
          const saved = await enqueueWrite(() =>
            saveExperiment(captured.experiment, captured.base, this.database),
          );
          if (version === this.version)
            this.publish({
              base: saved,
              experiment: saved,
              status: 'saved',
              message: '',
              conflicts: [],
            });
          else {
            const merged = mergeExperiments(captured.experiment, this.state.experiment, saved);
            this.publish({
              base: saved,
              experiment: merged.experiment,
              status: merged.conflicts.length ? 'conflict' : 'saving',
              conflicts: merged.conflicts,
              message: merged.conflicts.length
                ? 'Another tab changed the same fields. Keep both versions by saving this draft as a copy.'
                : '',
            });
          }
        } catch (error) {
          this.publish({
            status: error instanceof SaveConflictError ? 'conflict' : 'error',
            conflicts: error instanceof SaveConflictError ? error.fields : [],
            message:
              error instanceof SaveConflictError
                ? error.message
                : 'Could not save locally. This draft is kept in this tab. Retry saving or download a backup before closing.',
          });
        }
      }
    } finally {
      this.running = false;
    }
  }
  async useSavedVersion() {
    const latest = await this.database.experiments.get(this.state.experiment.id);
    if (!latest)
      throw new Error('The saved experiment is unavailable. Save this draft as a copy instead.');
    this.version++;
    this.publish({ base: latest, experiment: latest, status: 'saved', message: '', conflicts: [] });
  }
  async saveCopy(): Promise<StoredExperiment> {
    const draft = this.state.experiment,
      version = this.version;
    const now = Date.now();
    const copy: StoredExperiment = {
      ...draft,
      id: crypto.randomUUID(),
      title: `${draft.title.slice(0, 280)} (recovered copy)`,
      createdAt: now,
      updatedAt: now,
      revision: crypto.randomUUID(),
    };
    await enqueueWrite(() => this.database.experiments.add(copy));
    // Never clear changes typed while the copy was being saved.
    if (version === this.version) {
      const latest = await this.database.experiments.get(draft.id);
      this.publish({
        base: latest ?? copy,
        experiment: latest ?? copy,
        status: 'saved',
        message: '',
        conflicts: [],
      });
    }
    return copy;
  }
}

export function getExperimentSession(initial: StoredExperiment) {
  let session = sessions.get(initial.id);
  if (!session) {
    session = new ExperimentSession(initial);
    sessions.set(initial.id, session);
  }
  return session;
}

export function restoreDraftSessions(records: StoredExperiment[]) {
  if (typeof window === 'undefined') return;
  try {
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i);
      if (!key?.startsWith(prefix)) continue;
      const id = key.slice(prefix.length);
      if (sessions.has(id)) continue;
      const raw: unknown = JSON.parse(sessionStorage.getItem(key) ?? 'null');
      if (typeof raw === 'object' && raw !== null && 'base' in raw) {
        const base = validateExperiment(raw.base);
        getExperimentSession(records.find((record) => record.id === id) ?? base);
      }
    }
  } catch {
    /* Existing in-memory recovery remains available if tab storage is blocked. */
  }
  publishGlobal();
}
export function findUnsavedExperiment(id: string | null): Experiment | undefined {
  if (!id) return;
  const snapshot = sessions.get(id)?.getSnapshot();
  return snapshot?.status !== 'saved' ? snapshot?.experiment : undefined;
}

/** Archives include a separate copy of every pending/failed draft and retain saved records. */
export function includeUnsavedDrafts(saved: Experiment[]): Experiment[] {
  return [
    ...saved,
    ...[...sessions.values()]
      .filter((session) => session.getSnapshot().status !== 'saved')
      .map((session) => {
        const draft = session.getSnapshot().experiment;
        return {
          ...draft,
          id: crypto.randomUUID(),
          title: `${draft.title.slice(0, 280)} (unsaved draft)`,
        };
      }),
  ];
}
