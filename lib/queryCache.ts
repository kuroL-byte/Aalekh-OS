'use client';

interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

const cacheStore = new Map<string, CacheEntry<unknown>>();
const inFlightStore = new Map<string, Promise<unknown>>();
const epochStore = new Map<string, number>();
let globalEpoch = 0;

function getEffectiveEpoch(key: string): number {
  return globalEpoch + (epochStore.get(key) ?? 0);
}

/**
 * Map-based TTL cache with concurrent in-flight request deduplication.
 * Simultaneous callers for the same fresh or pending key share one promise.
 */
export async function cachedQuery<T>(
  key: string,
  ttlMs: number,
  fetcher: () => Promise<T>
): Promise<T> {
  const now = Date.now();
  const cached = cacheStore.get(key);
  if (cached && now - cached.timestamp < ttlMs) {
    return cached.data as T;
  }

  const existingInFlight = inFlightStore.get(key);
  if (existingInFlight) {
    return existingInFlight as Promise<T>;
  }

  const startEpoch = getEffectiveEpoch(key);
  const promise = fetcher()
    .then((result) => {
      // Only cache if this key was not invalidated while the request was in flight
      if (getEffectiveEpoch(key) === startEpoch) {
        cacheStore.set(key, { data: result, timestamp: Date.now() });
      }
      return result;
    })
    .finally(() => {
      if (inFlightStore.get(key) === promise) {
        inFlightStore.delete(key);
      }
    });

  inFlightStore.set(key, promise);
  return promise;
}

/**
 * Invalidates cached entries and pending in-flight deduplication handles.
 * When `prefix` is provided, clears any key starting with `prefix`; otherwise clears all.
 */
export function invalidateQueryCache(prefix?: string): void {
  if (!prefix) {
    globalEpoch += 1;
    cacheStore.clear();
    inFlightStore.clear();
    epochStore.clear();
    return;
  }

  for (const key of Array.from(cacheStore.keys())) {
    if (key.startsWith(prefix)) {
      cacheStore.delete(key);
      epochStore.set(key, (epochStore.get(key) ?? 0) + 1);
    }
  }
  for (const key of Array.from(inFlightStore.keys())) {
    if (key.startsWith(prefix)) {
      inFlightStore.delete(key);
      epochStore.set(key, (epochStore.get(key) ?? 0) + 1);
    }
  }
  epochStore.set(prefix, (epochStore.get(prefix) ?? 0) + 1);
}
