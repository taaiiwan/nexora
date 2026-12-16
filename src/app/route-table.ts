/**
 * The route table: which hash path is which screen. Pure (no React, no DOM) so
 * `node --test` can check it.
 *
 * Routes live in the URL hash (`#/app/create`) so any static host works and no
 * server rewrite rules are needed.
 */

export type RouteName =
  | 'landing'
  | 'signin'
  | 'signup'
  | 'explore'
  | 'listing'
  | 'privacy'
  | 'terms'
  | 'trust'
  | 'dashboard'
  | 'nexorans'
  | 'create'
  | 'describe'
  | 'guided'
  | 'review'
  | 'chat'
  | 'edit'
  | 'settings'
  | 'notfound';

export interface Route {
  name: RouteName;
  /** Normalised path without the query, always starting with "/". */
  path: string;
  /** Values for `:param` segments, decoded. */
  params: Record<string, string>;
  /** Parsed query string (`?c=abc` -> { c: 'abc' }). */
  query: Record<string, string>;
  /** Needs a signed-in person. */
  auth: boolean;
  /** Which chrome the screen lives in. */
  area: 'public' | 'app';
}

interface Def {
  name: Exclude<RouteName, 'notfound'>;
  pattern: string;
  auth: boolean;
}

const DEFS: readonly Def[] = [
  { name: 'landing', pattern: '/', auth: false },
  { name: 'signin', pattern: '/signin', auth: false },
  { name: 'signup', pattern: '/signup', auth: false },
  { name: 'explore', pattern: '/explore', auth: false },
  { name: 'listing', pattern: '/explore/:id', auth: false },
  { name: 'privacy', pattern: '/privacy', auth: false },
  { name: 'terms', pattern: '/terms', auth: false },
  { name: 'trust', pattern: '/trust', auth: false },
  { name: 'dashboard', pattern: '/app', auth: true },
  { name: 'nexorans', pattern: '/app/nexorans', auth: true },
  { name: 'create', pattern: '/app/create', auth: true },
  { name: 'describe', pattern: '/app/create/describe', auth: true },
  { name: 'guided', pattern: '/app/create/guided', auth: true },
  { name: 'review', pattern: '/app/create/review', auth: true },
  { name: 'chat', pattern: '/app/nexorans/:id', auth: true },
  { name: 'edit', pattern: '/app/nexorans/:id/edit', auth: true },
  { name: 'settings', pattern: '/app/settings', auth: true },
];

const decode = (s: string): string => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

function parseQuery(q: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!q) return out;
  for (const [k, v] of new URLSearchParams(q)) if (!(k in out)) out[k] = v;
  return out;
}

function match(def: Def, segments: string[]): Record<string, string> | null {
  const pat = def.pattern.split('/').filter(Boolean);
  if (pat.length !== segments.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < pat.length; i++) {
    const p = pat[i];
    const s = segments[i];
    if (p.startsWith(':')) {
      if (!s) return null;
      params[p.slice(1)] = decode(s);
    } else if (p !== s.toLowerCase()) return null;
  }
  return params;
}

/** `location.hash` (with or without the leading "#") -> the matching route. Unknown paths give `notfound`. */
export function parseHash(hash: string): Route {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  const qi = raw.indexOf('?');
  const pathPart = qi >= 0 ? raw.slice(0, qi) : raw;
  const query = parseQuery(qi >= 0 ? raw.slice(qi + 1) : '');
  const segments = pathPart.split('/').filter(Boolean);
  const path = '/' + segments.join('/');
  for (const def of DEFS) {
    const params = match(def, segments);
    if (params) return { name: def.name, path, params, query, auth: def.auth, area: def.pattern.startsWith('/app') ? 'app' : 'public' };
  }
  return { name: 'notfound', path, params: {}, query, auth: false, area: 'public' };
}

/** "/app/create" -> "#/app/create". */
export const hrefFor = (to: string): string => '#' + (to.startsWith('/') ? to : '/' + to);

/**
 * A `next` value that came from a URL is only used when it is an in-app path
 * that exists. Anything else (another site, a malformed value) falls back.
 */
export function safeNext(next: string | null | undefined, fallback = '/app'): string {
  if (!next || !/^\/(?!\/)[A-Za-z0-9\-._~%/?&=+]*$/.test(next)) return fallback;
  const r = parseHash(next);
  return r.name === 'notfound' ? fallback : next;
}

/** The path and query of a route, as one string (used to come back after sign-in). */
export function routeToNext(route: Pick<Route, 'path' | 'query'>): string {
  const q = new URLSearchParams(route.query).toString();
  return q ? `${route.path}?${q}` : route.path;
}

/** Builds a path with an encoded `next` parameter: "/signin?next=%2Fapp%2Fcreate". */
export function withNext(path: string, next: string): string {
  return `${path}?next=${encodeURIComponent(next)}`;
}
