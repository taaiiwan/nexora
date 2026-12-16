/**
 * Page chrome: the public header/footer, the signed-in app shell (sidebar on
 * wide screens, top bar and menu on narrow ones), the demo banner and toasts.
 */
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useApp } from '../app/context.tsx';
import type { Toast } from '../app/context.tsx';
import { useRoute } from '../app/router.ts';
import type { RouteName } from '../app/router.ts';
import { safeStorage } from '../lib/storage.ts';
import { DEMO_STORAGE_KEYS } from '../lib/backend.ts';
import { Avatar, Button, LinkButton, Link } from './ui.tsx';
import { IconAlert, IconCheck, IconCompass, IconHome, IconInfo, IconLayers, IconLogout, IconMenu, IconPlus, IconSliders, IconX } from './icons.tsx';
import type { IconProps } from './icons.tsx';
import { Wordmark } from './Wordmark.tsx';

const cx = (...parts: Array<string | false | null | undefined>): string => parts.filter(Boolean).join(' ');

export function SkipLink() {
  return (
    <a className="skip-link" href="#main" onClick={(e) => {
      // Hash routing owns the URL hash, so move focus ourselves instead of following the anchor.
      e.preventDefault();
      const main = document.getElementById('main');
      if (main) main.focus();
    }}>
      Skip to content
    </a>
  );
}

// ---------------------------------------------------------------------------
// Demo banner
// ---------------------------------------------------------------------------

export function DemoBanner() {
  const { backend, provider } = useApp();
  const [dismissed, setDismissed] = useState(() => safeStorage('local').getItem(DEMO_STORAGE_KEYS.bannerDismissed) === '1');
  if (backend.mode !== 'demo' || dismissed) return null;
  const long =
    provider.kind === 'unconfigured'
      ? 'Demo mode. Everything stays in this browser. No AI provider is set up, so chats will explain how to add one.'
      : 'Demo mode. Everything stays in this browser, and replies are demo replies, not written by an AI model.';
  return (
    <div className="demo-banner" role="region" aria-label="Demo mode">
      <p className="demo-banner__text">
        <span className="demo-banner__long">{long}</span>
        <span className="demo-banner__short">Demo mode · saved in this browser only</span>
      </p>
      <button
        type="button"
        className="demo-banner__close"
        aria-label="Dismiss demo notice"
        onClick={() => {
          safeStorage('local').setItem(DEMO_STORAGE_KEYS.bannerDismissed, '1');
          setDismissed(true);
        }}
      >
        <IconX size={16} />
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Toasts
// ---------------------------------------------------------------------------

function ToastItem({ toast, onDone }: { toast: Toast; onDone: (id: number) => void }) {
  useEffect(() => {
    const t = window.setTimeout(() => onDone(toast.id), toast.kind === 'error' ? 9000 : 5500);
    return () => window.clearTimeout(t);
  }, [toast.id, toast.kind, onDone]);
  const Icon = toast.kind === 'success' ? IconCheck : toast.kind === 'error' ? IconAlert : IconInfo;
  return (
    <li className={cx('toast', `toast--${toast.kind}`)}>
      <Icon size={18} className="toast__icon" />
      <span className="toast__text">{toast.text}</span>
      <button type="button" className="toast__close" aria-label="Dismiss message" onClick={() => onDone(toast.id)}>
        <IconX size={16} />
      </button>
    </li>
  );
}

export function Toaster() {
  const { toasts, dismissToast } = useApp();
  return (
    <div className="toaster" role="region" aria-label="Notifications" aria-live="polite">
      <ul>
        {toasts.map((t) => (
          <ToastItem key={t.id} toast={t} onDone={dismissToast} />
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Public shell
// ---------------------------------------------------------------------------

export function PublicShell({ children }: { children: ReactNode }) {
  const { session } = useApp();
  return (
    <div className="public-shell">
      <SkipLink />
      {__NEXORA_DEMO__ ? <DemoBanner /> : null}
      <header className="site-header">
        <div className="container site-header__inner">
          <Wordmark />
          <nav className="site-nav" aria-label="Main">
            <Link to="/explore" className="site-nav__link site-nav__link--optional">
              Explore
            </Link>
            {session ? (
              <LinkButton to="/app" variant="primary" size="sm">
                Open Nexora
              </LinkButton>
            ) : (
              <>
                <Link to="/signin" className="site-nav__link">
                  Sign in
                </Link>
                <LinkButton to="/signup" variant="primary" size="sm">
                  Get started
                </LinkButton>
              </>
            )}
          </nav>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="public-main">
        {children}
      </main>
      <footer className="site-footer">
        <div className="container site-footer__inner">
          <div className="site-footer__brand">
            <Wordmark size="sm" />
            <p className="muted">Intelligence, organized.</p>
          </div>
          <nav className="site-footer__links" aria-label="Footer">
            <Link to="/explore">Explore</Link>
            <Link to="/privacy">Privacy</Link>
            <Link to="/terms">Terms</Link>
            <Link to="/trust">Trust</Link>
          </nav>
          <p className="site-footer__note muted">© {new Date().getFullYear()} Nexora. An early build: what is planned is always labelled as planned. Operator and contact details: not yet published, see Trust.</p>
        </div>
      </footer>
    </div>
  );
}

// ---------------------------------------------------------------------------
// App shell
// ---------------------------------------------------------------------------

interface NavItem {
  to: string;
  label: string;
  Icon: (p: IconProps) => ReactNode;
  names: readonly RouteName[];
}

const NAV: readonly NavItem[] = [
  { to: '/app', label: 'Dashboard', Icon: IconHome, names: ['dashboard'] },
  { to: '/app/nexorans', label: 'My Nexorans', Icon: IconLayers, names: ['nexorans', 'chat', 'edit'] },
  { to: '/explore', label: 'Explore', Icon: IconCompass, names: ['explore', 'listing'] },
  { to: '/app/settings', label: 'Settings', Icon: IconSliders, names: ['settings'] },
];

function NavList({ active, onNavigate }: { active: RouteName; onNavigate?: () => void }) {
  return (
    <ul className="app-nav__list">
      {NAV.map(({ to, label, Icon, names }) => {
        const current = names.includes(active);
        return (
          <li key={to}>
            <Link to={to} className={cx('app-nav__link', current && 'is-current')} aria-current={current ? 'page' : undefined} onClick={onNavigate}>
              <Icon size={20} />
              <span>{label}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function AppShell({ children, fill }: { children: ReactNode; fill?: boolean }) {
  const route = useRoute();
  const { session, signOut } = useApp();
  const [menuOpen, setMenuOpen] = useState(false);
  const name = session?.user.displayName ?? '';

  useEffect(() => setMenuOpen(false), [route.path]);
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  const creating = route.name === 'create' || route.name === 'describe' || route.name === 'guided' || route.name === 'review';

  return (
    <div className={cx('app-shell', fill && 'app-shell--fill')}>
      <SkipLink />
      <aside className="app-sidebar">
        <div className="app-sidebar__top">
          <Wordmark />
        </div>
        <LinkButton to="/app/create" variant={creating ? 'secondary' : 'primary'} icon={<IconPlus size={18} />} className="app-sidebar__create">
          Create a Nexoran
        </LinkButton>
        <nav className="app-nav" aria-label="Main">
          <NavList active={route.name} />
        </nav>
        <div className="app-sidebar__user">
          <Avatar name={name} />
          <div className="app-sidebar__who">
            <p className="app-sidebar__name">{name}</p>
            <button type="button" className="app-sidebar__signout" onClick={() => void signOut()}>
              <IconLogout size={16} /> Sign out
            </button>
          </div>
        </div>
      </aside>

      <div className="app-frame">
        {__NEXORA_DEMO__ ? <DemoBanner /> : null}
        <header className="app-topbar">
          <Wordmark size="sm" />
          <div className="app-topbar__actions">
            <LinkButton to="/app/create" variant="primary" size="sm" icon={<IconPlus size={16} />}>
              Create
            </LinkButton>
            <Button variant="ghost" size="sm" aria-expanded={menuOpen} aria-controls="app-menu" aria-label={menuOpen ? 'Close menu' : 'Open menu'} onClick={() => setMenuOpen((o) => !o)} icon={menuOpen ? <IconX size={20} /> : <IconMenu size={20} />} />
          </div>
        </header>
        {menuOpen ? (
          <nav id="app-menu" className="app-menu" aria-label="Main">
            <NavList active={route.name} onNavigate={() => setMenuOpen(false)} />
            <div className="app-menu__user">
              <Avatar name={name} size={32} />
              <p className="app-sidebar__name">{name}</p>
              <Button variant="secondary" size="sm" icon={<IconLogout size={16} />} onClick={() => void signOut()}>
                Sign out
              </Button>
            </div>
          </nav>
        ) : null}
        <main id="main" tabIndex={-1} className={cx('app-main', fill && 'app-main--fill')}>
          <div className={cx('app-page', fill && 'app-page--fill')}>{children}</div>
        </main>
      </div>
    </div>
  );
}
