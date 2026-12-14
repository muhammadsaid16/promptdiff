'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Experiment } from '@/types/experiment';
import { db } from '@/lib/db';
import { enqueueWrite } from '@/lib/persistence';

export type SaveStatus = 'saved' | 'saving' | 'error';
export function useExperiment(initial: Experiment, onError: (message: string) => void) {
  const [experiment, setExperiment] = useState(initial);
  const [status, setStatus] = useState<SaveStatus>('saved');
  const current = useRef(initial);
  const revision = useRef(0);
  useEffect(() => {
    // Own autosaves have the same timestamp; a newer record came from a reset or another tab.
    if (initial.updatedAt > current.current.updatedAt) {
      current.current = initial;
      setExperiment(initial);
    }
  }, [initial]);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const persist = useCallback(
    (next: Experiment) => {
      const version = ++revision.current;
      setStatus('saving');
      void enqueueWrite(() => db.experiments.put(next))
        .then(() => {
          if (mounted.current && version === revision.current) setStatus('saved');
        })
        .catch(() => {
          if (mounted.current && version === revision.current) setStatus('error');
          onError(
            'Could not save locally. Keep this experiment open and retry, or export a report.',
          );
        });
    },
    [onError],
  );
  const update = useCallback(
    (patch: Partial<Experiment> | ((previous: Experiment) => Partial<Experiment>)) => {
      const next = {
        ...current.current,
        ...(typeof patch === 'function' ? patch(current.current) : patch),
        updatedAt: Math.max(Date.now(), current.current.updatedAt + 1),
      };
      current.current = next;
      setExperiment(next);
      persist(next);
    },
    [persist],
  );
  return { experiment, update, status, retry: () => persist(current.current) };
}
