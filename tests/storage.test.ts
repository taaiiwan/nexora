import { test } from 'node:test';
import assert from 'node:assert/strict';
import { memoryStorage, safeStorage } from '../src/lib/storage.ts';

function withGlobalStorage<T>(kind: 'localStorage' | 'sessionStorage', value: unknown, fn: () => T): T {
  const had = Object.getOwnPropertyDescriptor(globalThis, kind);
  Object.defineProperty(globalThis, kind, { value, configurable: true, writable: true });
  try {
    return fn();
  } finally {
    if (had) Object.defineProperty(globalThis, kind, had);
    else delete (globalThis as Record<string, unknown>)[kind];
  }
}

test('memoryStorage behaves like Web Storage', () => {
  const s = memoryStorage({ a: '1' });
  assert.equal(s.getItem('a'), '1');
  assert.equal(s.getItem('missing'), null);
  s.setItem('b', '2');
  assert.deepEqual(s.keys().sort(), ['a', 'b']);
  s.removeItem('a');
  assert.equal(s.getItem('a'), null);
  s.clear();
  assert.deepEqual(s.keys(), []);
});

test('safeStorage falls back to memory when the browser has no storage', () => {
  withGlobalStorage('localStorage', undefined, () => {
    const s = safeStorage('local');
    s.setItem('k', 'v');
    assert.equal(s.getItem('k'), 'v');
    s.removeItem('k');
    assert.equal(s.getItem('k'), null);
  });
});

test('safeStorage survives a storage that throws on every call', () => {
  const hostile = {
    getItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('blocked');
    },
    removeItem() {
      throw new Error('blocked');
    },
  };
  withGlobalStorage('localStorage', hostile, () => {
    const s = safeStorage('local');
    s.setItem('k', 'v');
    assert.equal(s.getItem('k'), 'v');
  });
});

test('safeStorage uses real storage when it works, and a full one falls back per key', () => {
  const data = new Map<string, string>();
  let full = false;
  const real = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (full && k !== '__nexora_probe__') throw new Error('QuotaExceededError');
      data.set(k, v);
    },
    removeItem: (k: string) => {
      data.delete(k);
    },
  };
  withGlobalStorage('localStorage', real, () => {
    const s = safeStorage('local');
    s.setItem('a', '1');
    assert.equal(data.get('a'), '1', 'written through to real storage');
    full = true;
    s.setItem('b', '2');
    assert.equal(data.has('b'), false);
    assert.equal(s.getItem('b'), '2', 'kept in memory when storage is full');
    assert.equal(s.getItem('a'), '1');
  });
});
