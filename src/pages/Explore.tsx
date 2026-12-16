/**
 * Explore: the Nexorans people have chosen to publish, plus the team's samples.
 * Public: no sign-in needed to browse. Only PublicListing data is ever shown.
 */
import { useEffect, useState } from 'react';
import { useApp } from '../app/context.tsx';
import { useAsync } from '../app/hooks.ts';
import { navigate, useRoute } from '../app/router.ts';
import { errorMessage } from '../lib/backend.ts';
import { plural } from '../lib/format.ts';
import { CATEGORIES } from '../lib/types.ts';
import type { Category } from '../lib/types.ts';
import { Button, EmptyState, ErrorState, Link, LinkButton, PageHeader, RadioChips, Skeleton, TextInput } from '../components/ui.tsx';
import { ListingCard } from '../components/listing.tsx';

type Filter = Category | 'all';

const isCategory = (v: string | undefined): v is Category => !!v && (CATEGORIES as readonly string[]).includes(v);

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function Explore() {
  const { backend, session } = useApp();
  const route = useRoute();
  const [search, setSearch] = useState(route.query.q ?? '');
  const [filter, setFilter] = useState<Filter>(isCategory(route.query.category) ? route.query.category : 'all');
  const q = useDebounced(search.trim(), 200);

  // Keep the filters in the address so a link or a refresh gives the same view.
  useEffect(() => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (filter !== 'all') params.set('category', filter);
    const qs = params.toString();
    navigate(`/explore${qs ? `?${qs}` : ''}`, { replace: true });
  }, [q, filter]);

  const list = useAsync(() => backend.listListings({ search: q, category: filter === 'all' ? null : filter }), [backend, q, filter]);
  const filtered = q !== '' || filter !== 'all';
  const items = list.data;

  function clear() {
    setSearch('');
    setFilter('all');
  }

  return (
    <div className="container explore-page">
      <PageHeader
        title="Explore Nexorans"
        subtitle="Nexorans that people have chosen to share, and a few samples from the Nexora team. Each one’s instructions stay private with its creator."
        documentTitle="Explore"
      />

      {!session ? (
        <p className="explore-cta muted">
          You can browse without an account. <Link to="/signup">Create one</Link> to save a Nexoran and chat with it.
        </p>
      ) : null}

      <form className="explore-filters" role="search" onSubmit={(e) => e.preventDefault()}>
        <TextInput label="Search" type="search" value={search} onChange={setSearch} placeholder="Name, topic or role" className="explore-filters__search" autoComplete="off" />
        <RadioChips<Filter>
          legend="Category"
          value={filter}
          onChange={setFilter}
          options={[{ value: 'all', label: 'All' }, ...CATEGORIES.map((c) => ({ value: c as Filter, label: c }))]}
        />
      </form>

      <p className="explore-count muted" role="status" aria-live="polite">
        {items ? (items.length ? `${plural(items.length, 'Nexoran')}${filtered ? ' match' : ''}` : '') : 'Loading…'}
      </p>

      {list.error && !items ? (
        <ErrorState title="We couldn’t load Explore" message={errorMessage(list.error)} onRetry={list.reload} />
      ) : !items ? (
        <div className="listing-grid" aria-hidden="true">
          <Skeleton height={190} />
          <Skeleton height={190} />
          <Skeleton height={190} />
        </div>
      ) : items.length === 0 ? (
        filtered ? (
          <EmptyState
            title="No Nexorans match"
            action={
              <Button variant="secondary" onClick={clear}>
                Clear search and filter
              </Button>
            }
          >
            Try a different word, or look in another category.
          </EmptyState>
        ) : (
          <EmptyState title="Nothing has been shared yet" action={<LinkButton to={session ? '/app/nexorans' : '/signup'} variant="primary">{session ? 'Publish one of yours' : 'Create an account'}</LinkButton>}>
            Be the first: create a Nexoran and publish it from My Nexorans.
          </EmptyState>
        )
      ) : (
        <ul className="listing-grid" aria-label="Nexorans">
          {items.map((l) => (
            <li key={l.id}>
              <ListingCard listing={l} href={`#/explore/${encodeURIComponent(l.id)}`} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
