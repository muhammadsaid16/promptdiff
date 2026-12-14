'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { StoredExperiment } from '@/lib/db';
import {
  getExperimentSession,
  getDraftSummaries,
  getServerDraftSummaries,
  subscribeDrafts,
  refreshDraftSummaries,
} from '@/lib/drafts';
export type { SaveStatus } from '@/lib/drafts';

export function useExperiment(initial: StoredExperiment) {
  const [session] = useState(() => getExperimentSession(initial));
  const snapshot = useSyncExternalStore(
    session.subscribe,
    session.getSnapshot,
    session.getSnapshot,
  );
  useEffect(() => {
    session.acceptRemote(initial);
  }, [session, initial]);
  useEffect(() => {
    refreshDraftSummaries();
  }, []);
  return {
    ...snapshot,
    update: session.update,
    retry: session.retry,
    useSavedVersion: () => session.useSavedVersion(),
    saveCopy: () => session.saveCopy(),
  };
}
export function useDraftSummaries() {
  const drafts = useSyncExternalStore(subscribeDrafts, getDraftSummaries, getServerDraftSummaries);
  useEffect(() => {
    if (!drafts.length) return;
    function preventLoss(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', preventLoss);
    return () => window.removeEventListener('beforeunload', preventLoss);
  }, [drafts.length]);
  return drafts;
}
