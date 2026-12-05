// One lease per operation, including startup. Shutdown closes admission first;
// resetting a failed update never revives a previously aborted lease.
const leases = new Map<AbortController, Promise<void>>();
let closing = false;
let generation = 0;
export const desktopWorkerGeneration = () => generation;
export const desktopWorkersBusy = () => leases.size !== 0;
export function assertDesktopWorkerStartsAllowed() {
  if (closing) throw Error('Desktop workers are shutting down');
}
export function acquireDesktopWorker() {
  assertDesktopWorkerStartsAllowed();
  const controller = new AbortController();
  let resolve!: () => void;
  leases.set(controller, new Promise<void>(r => { resolve = r; }));
  return { signal: controller.signal, release() { leases.delete(controller); resolve(); } };
}
export function resetDesktopWorkers() { closing = false; }
export function preventDesktopWorkerStarts() {
  closing = true;
  generation++;
}
export async function shutdownDesktopWorkers() {
  preventDesktopWorkerStarts();
  const pending = [...leases.values()];
  for (const controller of leases.keys()) controller.abort();
  if (!pending.length) return;
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([Promise.all(pending), new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(Error('Timed out stopping desktop workers')), 10000);
    })]);
  } finally { clearTimeout(timer); }
}
