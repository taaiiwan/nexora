/**
 * Routing and page chrome. Chooses the shell, guards signed-in routes, keeps
 * focus and scroll sensible when the route changes.
 */
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { useApp } from './context.tsx';
import { currentRoute, navigate, routeToNext, safeNext, useRoute, withNext } from './router.ts';
import type { Route } from './router.ts';
import { AppShell, PublicShell, Toaster } from '../components/Shell.tsx';
import { LoadingState } from '../components/ui.tsx';
import { Landing } from '../pages/Landing.tsx';
import { SignIn, SignUp } from '../pages/Auth.tsx';
import { Explore } from '../pages/Explore.tsx';
import { ListingDetail } from '../pages/ListingDetail.tsx';
import { Privacy, Terms, Trust } from '../pages/Legal.tsx';
import { NotFound } from '../pages/NotFound.tsx';
import { Dashboard } from '../pages/Dashboard.tsx';
import { MyNexorans } from '../pages/MyNexorans.tsx';
import { Settings } from '../pages/Settings.tsx';
import { CreateHub } from '../pages/Create.tsx';
import { Describe } from '../pages/Describe.tsx';
import { Guided } from '../pages/Guided.tsx';
import { Review } from '../pages/Review.tsx';
import { Chat } from '../pages/Chat.tsx';

function renderPage(route: Route): ReactNode {
  switch (route.name) {
    case 'landing':
      return <Landing />;
    case 'signin':
      return <SignIn />;
    case 'signup':
      return <SignUp />;
    case 'explore':
      return <Explore />;
    case 'listing':
      return <ListingDetail id={route.params.id ?? ''} />;
    case 'privacy':
      return <Privacy />;
    case 'terms':
      return <Terms />;
    case 'trust':
      return <Trust />;
    case 'dashboard':
      return <Dashboard />;
    case 'nexorans':
      return <MyNexorans />;
    case 'create':
      return <CreateHub />;
    case 'describe':
      return <Describe />;
    case 'guided':
      return <Guided />;
    case 'review':
      return <Review mode="create" />;
    case 'edit':
      return <Review mode="edit" id={route.params.id ?? ''} />;
    case 'chat':
      return <Chat id={route.params.id ?? ''} conversationId={route.query.c} />;
    case 'settings':
      return <Settings />;
    default:
      return <NotFound />;
  }
}

export function App() {
  const route = useRoute();
  const { session, sessionReady } = useApp();
  const first = useRef(true);

  // Guard: signed-in routes need a session; sign-in and sign-up bounce a signed-in person onward.
  const needsRedirectToSignIn = route.auth && sessionReady && !session;
  const needsRedirectOnward = (route.name === 'signin' || route.name === 'signup') && sessionReady && !!session;
  useEffect(() => {
    // Read the live route: a redirect decided on a stale render must not win over a newer navigation.
    const live = currentRoute();
    if (live.path !== route.path) return;
    if (needsRedirectToSignIn) navigate(withNext('/signin', routeToNext(route)), { replace: true });
    else if (needsRedirectOnward) navigate(safeNext(route.query.next), { replace: true });
  }, [needsRedirectToSignIn, needsRedirectOnward, route]);

  // New screen: back to the top, and focus its heading so keyboard and screen-reader users start there.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    window.scrollTo(0, 0);
    const id = window.requestAnimationFrame(() => {
      const h = document.querySelector<HTMLElement>('main [data-page-title]');
      (h ?? document.getElementById('main'))?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(id);
  }, [route.path]);

  const inApp = route.area === 'app' || ((route.name === 'explore' || route.name === 'listing') && !!session);

  let body: ReactNode;
  if (route.auth && (!sessionReady || !session)) body = <LoadingState page label="Opening Nexora…" />;
  else if ((route.name === 'signin' || route.name === 'signup') && session) body = <LoadingState page label="Taking you in…" />;
  else body = renderPage(route);

  return (
    <>
      {inApp ? <AppShell fill={route.name === 'chat'}>{body}</AppShell> : <PublicShell>{body}</PublicShell>}
      <Toaster />
    </>
  );
}
