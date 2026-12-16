/**
 * Entry point. Builds the backend and the chat provider description, then mounts the app.
 *
 * Two builds exist, chosen when the bundle is made (src/lib/build-mode.ts):
 *  - Production (the default build; needs NEXORA_SUPABASE_URL and
 *    NEXORA_SUPABASE_PUBLISHABLE_KEY and fails without them): the real Supabase
 *    backend. Accounts and Nexorans live in the database; replies come from the
 *    Nexora server (/api/chat/*). The demo code is not in this bundle at all.
 *  - Demo (`node scripts/build.cjs --demo`, on purpose only): the browser-only
 *    demo backend, with demo replies that are always labelled as such. The test
 *    suite runs on this build.
 *
 * Demo-only switches (query string goes before the "#": index.html?provider=none#/app):
 *   ?provider=none  "no provider configured": chats explain how to set one up
 *   ?delay=<ms>     artificial delay of the demo provider, to see loading states
 */
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';
import { App } from './app/App.tsx';
import { AppProvider } from './app/context.tsx';
import type { Backend } from './lib/backend.ts';
import type { ChatProvider } from './lib/provider.ts';
import { createDemoBackend, createDemoProvider, createUnconfiguredProvider } from './lib/demo/index.ts';
import { buildSupabaseConfig } from './lib/supabase/config.ts';
import { createSupabaseBackend } from './lib/supabase/backend.ts';
import { createServerProvider, probeServerProvider } from './lib/supabase/provider.ts';

function Live(props: { backend: Backend }) {
  // Until the server answers, assume it can chat; if it says no model is set up, say so.
  const [provider, setProvider] = useState<ChatProvider>(() => createServerProvider('live'));
  useEffect(() => {
    let alive = true;
    void probeServerProvider().then((kind) => {
      if (alive && kind === 'unconfigured') setProvider(createServerProvider('unconfigured'));
    });
    return () => {
      alive = false;
    };
  }, []);
  return (
    <AppProvider backend={props.backend} provider={provider}>
      <App />
    </AppProvider>
  );
}

function mountDemo(root: HTMLElement): void {
  const params = new URLSearchParams(window.location.search);
  const delay = Number(params.get('delay'));
  const provider =
    params.get('provider') === 'none'
      ? createUnconfiguredProvider()
      : createDemoProvider(Number.isFinite(delay) && params.has('delay') ? { delayMs: Math.max(0, Math.min(delay, 20000)) } : {});
  const backend = createDemoBackend({ provider });
  createRoot(root).render(
    <AppProvider backend={backend} provider={provider}>
      <App />
    </AppProvider>,
  );
}

function mount(): void {
  const root = document.getElementById('root');
  if (!root) return;
  if (__NEXORA_DEMO__) {
    mountDemo(root);
    return;
  }
  // Production: Supabase only. There is nothing to fall back to.
  let backend: Backend | null = null;
  try {
    const supabase = buildSupabaseConfig();
    if (supabase) backend = createSupabaseBackend({ url: supabase.url, publishableKey: supabase.publishableKey });
  } catch {
    backend = null;
  }
  if (!backend) {
    root.textContent = 'Nexora is not set up correctly and cannot start. Please try again later.';
    return;
  }
  createRoot(root).render(<Live backend={backend} />);
}

mount();
