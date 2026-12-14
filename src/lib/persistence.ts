/** Serialize writes across workspace mounts and utilities so resets cannot race autosave. */
let pending: Promise<unknown> = Promise.resolve();
export function enqueueWrite<T>(operation: () => Promise<T>): Promise<T> {
  const next = pending.catch(() => undefined).then(operation);
  pending = next;
  return next;
}
export function waitForWrites(): Promise<unknown> {
  return pending.catch(() => undefined);
}
