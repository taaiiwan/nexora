/**
 * Hash router (React side). The route table itself is in route-table.ts.
 *
 *   useRoute()                 -> the current Route; re-renders on every change
 *   navigate('/app', {replace}) -> go somewhere (sync: the new route is visible at once)
 *
 * `navigate` uses the History API and then tells every subscriber, rather than
 * assigning `location.hash` and waiting for an asynchronous `hashchange`. That
 * keeps "sign out, then land on the home page" from racing the sign-in guard.
 */
import { useMemo, useSyncExternalStore } from 'react';
import { hrefFor, parseHash } from './route-table.ts';
import type { Route } from './route-table.ts';

export type { Route, RouteName } from './route-table.ts';
export { hrefFor, parseHash, routeToNext, safeNext, withNext } from './route-table.ts';

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener('hashchange', listener);
  window.addEventListener('popstate', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('hashchange', listener);
    window.removeEventListener('popstate', listener);
  };
}

const snapshot = (): string => window.location.hash;

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, snapshot, () => '');
  return useMemo(() => parseHash(hash), [hash]);
}

export function navigate(to: string, opts: { replace?: boolean } = {}): void {
  const href = hrefFor(to);
  if (window.location.hash === href) {
    notify();
    return;
  }
  if (opts.replace) window.history.replaceState(null, '', href);
  else window.history.pushState(null, '', href);
  notify();
}

/** The current route right now (not a hook): for event handlers and effects that must not use a stale render. */
export const currentRoute = (): Route => parseHash(window.location.hash);
