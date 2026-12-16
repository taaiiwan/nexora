/**
 * App context: the backend, the chat provider's description, the session and
 * toasts. Pages read it with `useApp()`.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Backend, Session } from '../lib/backend.ts';
import type { ChatProvider } from '../lib/provider.ts';
import { navigate } from './router.ts';

export type ToastKind = 'success' | 'error' | 'info';
export interface Toast {
  id: number;
  kind: ToastKind;
  text: string;
}

export interface AppContextValue {
  backend: Backend;
  provider: { kind: ChatProvider['kind']; label: string };
  /** The signed-in session, or null. Meaningful once `sessionReady` is true. */
  session: Session | null;
  /** False only until the first session lookup finishes. */
  sessionReady: boolean;
  /** Shows a short message. Identical messages that are already showing are not repeated. */
  toast: (kind: ToastKind, text: string) => void;
  /** Signs out, clears toasts and goes to the home page. */
  signOut: () => Promise<void>;
  /** Deletes the account and everything it owns, then goes to the home page and confirms. */
  deleteAccount: () => Promise<void>;
  toasts: readonly Toast[];
  dismissToast: (id: number) => void;
}

const Ctx = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp must be used inside <AppProvider>.');
  return v;
}

export function AppProvider(props: { backend: Backend; provider: ChatProvider; children: ReactNode }) {
  const { backend, provider } = props;
  const [session, setSession] = useState<Session | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);
  const signingOut = useRef(false);
  const hadSession = useRef(false);

  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const toast = useCallback((kind: ToastKind, text: string) => {
    setToasts((list) => {
      if (list.some((t) => t.kind === kind && t.text === text)) return list;
      return [...list, { id: nextId.current++, kind, text }].slice(-4);
    });
  }, []);

  useEffect(() => {
    let alive = true;
    const apply = (s: Session | null) => {
      if (!alive) return;
      if (!s && hadSession.current && !signingOut.current) {
        // The session ended by itself (expired, or signed out in another tab).
        setToasts([{ id: nextId.current++, kind: 'info', text: 'Your session has ended. Sign in again to continue.' }]);
      } else if (!s) {
        setToasts([]);
      }
      hadSession.current = !!s;
      setSession(s);
      setSessionReady(true);
    };
    const off = backend.onSessionChange(apply);
    backend.getSession().then(apply, () => apply(null));
    return () => {
      alive = false;
      off();
    };
  }, [backend]);

  const signOut = useCallback(async () => {
    signingOut.current = true;
    try {
      navigate('/', { replace: true });
      await backend.signOut();
      setToasts([]);
    } finally {
      signingOut.current = false;
    }
  }, [backend]);

  const deleteAccount = useCallback(async () => {
    // Same flag as signOut: ending the session here is intended, so no "your session has ended" message.
    signingOut.current = true;
    try {
      await backend.deleteAccount();
      navigate('/', { replace: true });
      setToasts([{ id: nextId.current++, kind: 'success', text: 'Your account and everything in it has been deleted.' }]);
    } finally {
      signingOut.current = false;
    }
  }, [backend]);

  const value = useMemo<AppContextValue>(
    () => ({
      backend,
      provider: { kind: provider.kind, label: provider.label },
      session,
      sessionReady,
      toast,
      signOut,
      deleteAccount,
      toasts,
      dismissToast,
    }),
    [backend, provider.kind, provider.label, session, sessionReady, toast, signOut, deleteAccount, toasts, dismissToast],
  );
  return <Ctx.Provider value={value}>{props.children}</Ctx.Provider>;
}
