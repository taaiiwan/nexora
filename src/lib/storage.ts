/**
 * Browser storage that never throws.
 *
 * localStorage can be missing or blocked (private windows, embedded previews,
 * cleared site data) and can fail when full. Everything here falls back to
 * memory, so the product keeps working for the current visit; the data simply
 * does not outlive it. Data kept in storage is a convenience copy (drafts, the
 * demo database), never the only record of anything that matters.
 */
import type { KeyValueStorage } from './backend.ts';

export interface MemoryStorage extends KeyValueStorage {
  clear(): void;
  keys(): string[];
}

export function memoryStorage(initial: Record<string, string> = {}): MemoryStorage {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? (map.get(k) as string) : null),
    setItem: (k, v) => {
      map.set(k, String(v));
    },
    removeItem: (k) => {
      map.delete(k);
    },
    clear: () => map.clear(),
    keys: () => [...map.keys()],
  };
}

/** True if the browser storage of this kind works right now (read, write and delete). */
function works(store: Storage | undefined): store is Storage {
  if (!store) return false;
  try {
    const probe = '__nexora_probe__';
    store.setItem(probe, '1');
    const ok = store.getItem(probe) === '1';
    store.removeItem(probe);
    return ok;
  } catch {
    return false;
  }
}

/**
 * `local` survives the browser being closed, `session` only the tab. If the
 * real storage is unavailable, or fails later (quota), a memory copy takes over.
 */
export function safeStorage(kind: 'local' | 'session' = 'local'): KeyValueStorage {
  const fallback = memoryStorage();
  let real: Storage | undefined;
  try {
    const candidate = kind === 'local' ? globalThis.localStorage : globalThis.sessionStorage;
    real = works(candidate) ? candidate : undefined;
  } catch {
    real = undefined;
  }
  if (!real) return fallback;
  const store = real;
  return {
    getItem(k) {
      try {
        const v = store.getItem(k);
        return v ?? fallback.getItem(k);
      } catch {
        return fallback.getItem(k);
      }
    },
    setItem(k, v) {
      try {
        store.setItem(k, v);
        fallback.removeItem(k);
      } catch {
        fallback.setItem(k, v);
      }
    },
    removeItem(k) {
      fallback.removeItem(k);
      try {
        store.removeItem(k);
      } catch {
        /* nothing to do */
      }
    },
  };
}
