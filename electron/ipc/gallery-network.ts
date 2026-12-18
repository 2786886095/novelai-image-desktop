import http from 'node:http';
import https from 'node:https';
import axios, { type AxiosRequestConfig } from 'axios';
import { proxyConfigForUrl } from './proxy';
import { getSettings } from './store';

// Shared keep-alive agents avoid repeated TLS handshakes across gallery thumbnails and pages.
const directHttpAgent = new http.Agent({ keepAlive: true, maxSockets: 16, keepAliveMsecs: 15_000 });
const directHttpsAgent = new https.Agent({ keepAlive: true, maxSockets: 16, keepAliveMsecs: 15_000 });

function isTransientGalleryError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const failure = error as { code?: string; message?: string; response?: { status?: number } };
  if (failure.response?.status !== undefined) return false;
  if (['ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN', 'ERR_NETWORK', 'EPIPE', 'ENOTFOUND'].includes(failure.code ?? '')) {
    return true;
  }
  const message = String(failure.message ?? '');
  return /socket disconnected before secure TLS|socket hang up|ECONNRESET|TLS connection/i.test(message);
}

/** Public gallery GETs must resolve PAC for their own host, not GitHub/update. */
export async function galleryGet<T = unknown>(url: string, options: AxiosRequestConfig = {}) {
  const controller = new AbortController();
  const timeout = Number(options.timeout) > 0 ? Number(options.timeout) : 30_000;
  const deadline = Date.now() + timeout;
  const abort = () => controller.abort();
  options.signal?.addEventListener?.('abort', abort);
  if (options.signal?.aborted) abort();
  const timer = setTimeout(() => controller.abort(new Error('Gallery request timed out')), timeout);
  try {
    const route = await abortableGalleryWork(proxyConfigForUrl('update', url, getSettings()), controller.signal);
    controller.signal.throwIfAborted();
    const keepAliveAgents = !('httpAgent' in route) && !('httpsAgent' in route)
      ? { httpAgent: directHttpAgent, httpsAgent: directHttpsAgent }
      : {};
    for (let attempt = 0; ; attempt += 1) {
      const remaining = Math.max(1, deadline - Date.now());
      try {
        return await abortableGalleryWork(
          axios.get<T>(url, { ...keepAliveAgents, ...options, ...route, signal: controller.signal, timeout: remaining }),
          controller.signal,
        );
      } catch (error) {
        if (attempt >= 2 || controller.signal.aborted || !isTransientGalleryError(error) || deadline - Date.now() <= 400) {
          throw error;
        }
        await abortableGalleryWork(new Promise<void>((resolve) => setTimeout(resolve, 250 * (attempt + 1))), controller.signal);
      }
    }
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener?.('abort', abort);
  }
}

function abortableGalleryWork<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const aborted = () => reject(signal.reason ?? new Error('Gallery request cancelled'));
    if (signal.aborted) { work.catch(() => undefined); aborted(); return; }
    signal.addEventListener('abort', aborted, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', aborted));
  });
}

/** Optional metadata may enrich a page, but never hold a ready list hostage. */
export function optionalGalleryValue<T>(value: Promise<T>, waitMs = 250): Promise<T | null> {
  return new Promise(resolve => {
    const timer = setTimeout(() => resolve(null), waitMs);
    value.then(result => { clearTimeout(timer); resolve(result); }, () => { clearTimeout(timer); resolve(null); });
  });
}

const imageLanes = new Map<string, { active: number; queue: Array<() => void> }>();
/** Keep image traffic bounded per gallery source so one stalled source cannot starve another. */
export async function galleryImageSlot<T>(load: () => Promise<T>, lane = 'default'): Promise<T> {
  let state = imageLanes.get(lane);
  if (!state) {
    state = { active: 0, queue: [] };
    imageLanes.set(lane, state);
  }
  await new Promise<void>(resolve => {
    const enter = () => { state!.active++; resolve(); };
    if (state!.active < 6) enter(); else state!.queue.push(enter);
  });
  try { return await load(); }
  finally {
    state.active--;
    const next = state.queue.shift();
    if (next) next();
    else if (state.active === 0) imageLanes.delete(lane);
  }
}
