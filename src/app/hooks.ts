import { useCallback, useEffect, useRef, useState } from 'react';
import type { DependencyList } from 'react';

export interface AsyncState<T> {
  /** The latest successful result. Kept while reloading so lists do not flash empty. */
  data: T | undefined;
  /** The error from the latest attempt, or undefined. */
  error: unknown;
  /** True while a request is in flight (including the first one). */
  loading: boolean;
  /** Runs the request again. */
  reload: () => void;
}

/**
 * Runs an async function when the dependencies change and tracks loading,
 * result and error. Results from a superseded or unmounted request are ignored.
 */
export function useAsync<T>(fn: () => Promise<T>, deps: DependencyList): AsyncState<T> {
  const [state, setState] = useState<{ data: T | undefined; error: unknown; loading: boolean }>({
    data: undefined,
    error: undefined,
    loading: true,
  });
  const [version, setVersion] = useState(0);
  const latest = useRef(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => {
    const id = ++latest.current;
    setState((s) => (s.loading && s.error === undefined ? s : { data: s.data, error: undefined, loading: true }));
    fnRef.current().then(
      (data) => {
        if (latest.current === id) setState({ data, error: undefined, loading: false });
      },
      (error: unknown) => {
        if (latest.current === id) setState((s) => ({ data: s.data, error, loading: false }));
      },
    );
    return () => {
      // Invalidate so a late result from this run is dropped.
      if (latest.current === id) latest.current = id + 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { ...state, reload };
}

/** Sets the browser tab title to "<title> · Nexora" (or just the brand line when none is given). */
export function useDocumentTitle(title?: string): void {
  useEffect(() => {
    document.title = title ? `${title} · Nexora` : 'Nexora: Intelligence, organized.';
  }, [title]);
}
