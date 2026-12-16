import { useApp } from '../app/context.tsx';
import { EmptyState, LinkButton } from '../components/ui.tsx';
import { IconCompass } from '../components/icons.tsx';
import { useDocumentTitle } from '../app/hooks.ts';

/** Shown for any route that does not exist. Has its own h1 so keyboard and screen-reader users land somewhere meaningful. */
export function NotFound() {
  const { session } = useApp();
  useDocumentTitle('Page not found');
  return (
    <div className="container notfound-page">
      <EmptyState
        page
        icon={<IconCompass size={28} />}
        title="We couldn’t find that page"
        action={
          <>
            <LinkButton to={session ? '/app' : '/'} variant="primary">
              {session ? 'Go to your dashboard' : 'Go to the home page'}
            </LinkButton>
            <LinkButton to="/explore" variant="secondary">
              Explore community Nexorans
            </LinkButton>
          </>
        }
      >
        The link may be out of date, or the address may have a typo. Nothing has been lost.
      </EmptyState>
    </div>
  );
}
