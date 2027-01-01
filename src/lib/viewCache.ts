/**
 * Lightweight in-memory Stale-While-Revalidate (SWR) cache for desktop views.
 * Keeps tab switches instant (0ms paint with last known data, zero layout shift)
 * while each view still revalidates silently against local SQLite in the background.
 */

const cache = new Map<string, unknown>();

export function getCached<T>(key: string): T | undefined {
  return cache.get(key) as T | undefined;
}

export function setCached<T>(key: string, value: T): T {
  cache.set(key, value);
  return value;
}

export function deleteCached(key: string): void {
  cache.delete(key);
}

export function clearViewCache(): void {
  cache.clear();
}
