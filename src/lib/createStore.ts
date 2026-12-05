import { useSyncExternalStore, useRef } from 'react';

export interface Store<T> {
  get(): T;
  set(patch: Partial<T> | ((s: T) => Partial<T>)): void;
  subscribe(fn: () => void): () => void;
}

export function createStore<T extends object>(initial: T): Store<T> {
  let state = initial;
  const subs = new Set<() => void>();
  return {
    get: () => state,
    set(patch) {
      const p = typeof patch === 'function' ? patch(state) : patch;
      state = { ...state, ...p };
      subs.forEach((f) => f());
    },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
}

function shallowEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a as object), kb = Object.keys(b as object);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => Object.is((a as any)[k], (b as any)[k]));
}

export function useStore<T, S>(store: { get(): T; subscribe(fn: () => void): () => void }, selector: (s: T) => S): S {
  const cache = useRef<{ s: S } | null>(null);
  const getSnap = () => {
    const next = selector(store.get());
    if (cache.current && shallowEqual(cache.current.s, next)) return cache.current.s;
    cache.current = { s: next };
    return next;
  };
  return useSyncExternalStore(store.subscribe, getSnap, getSnap);
}
