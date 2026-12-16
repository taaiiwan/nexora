/**
 * My Nexorans: everything the person has made (open, edit, publish, delete),
 * plus the community Nexorans they saved.
 */
import { useMemo, useState } from 'react';
import { useApp } from '../app/context.tsx';
import { useAsync } from '../app/hooks.ts';
import { errorMessage } from '../lib/backend.ts';
import type { AssistantListItem } from '../lib/backend.ts';
import { plural, timeAgo, truncate } from '../lib/format.ts';
import type { Assistant, SavedListing } from '../lib/types.ts';
import { Sigil } from '../components/Sigil.tsx';
import { Badge, Button, Card, EmptyState, ErrorState, LinkButton, LoadingState, Notice, PageHeader, TextInput } from '../components/ui.tsx';
import { ConfirmDialog, PublishDialog, VisibilityBadge } from '../components/nexoran.tsx';
import { IconChat, IconEdit, IconGlobe, IconLayers, IconPlus, IconTrash } from '../components/icons.tsx';

const SEARCH_FROM = 4;

function matches(a: AssistantListItem, q: string): boolean {
  const hay = [a.name, a.description, a.role, a.purpose, a.expertise.join(' '), a.category ?? ''].join(' ').toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w));
}

function NexoranCard(props: {
  a: AssistantListItem;
  onPublish: (a: Assistant) => void;
  onUnpublish: (a: Assistant) => void;
  onDelete: (a: Assistant) => void;
}) {
  const { a } = props;
  return (
    <Card as="li" className="mynx-card" interactive>
      <div className="mynx-card__top">
        <Sigil seed={a.id} size={44} />
        <div className="mynx-card__titles">
          <h3 className="mynx-card__name">{a.name}</h3>
          <p className="mynx-card__role muted">{a.role}</p>
        </div>
        <VisibilityBadge visibility={a.visibility} />
      </div>
      <p className="mynx-card__desc">{truncate(a.description, 160)}</p>
      <p className="mynx-card__meta muted">
        {plural(a.conversationCount, 'conversation')}
        {a.lastMessageAt ? ` · last chat ${timeAgo(a.lastMessageAt)}` : ' · no chats yet'}
        {a.visibility === 'public' && a.category ? ` · ${a.category}` : ''}
      </p>
      <div className="mynx-card__actions">
        <LinkButton to={`/app/nexorans/${a.id}`} variant="primary" size="sm" icon={<IconChat size={16} />} aria-label={`Chat with ${a.name}`}>
          Chat
        </LinkButton>
        <LinkButton to={`/app/nexorans/${a.id}/edit`} variant="secondary" size="sm" icon={<IconEdit size={16} />} aria-label={`Edit ${a.name}`}>
          Edit
        </LinkButton>
        {a.visibility === 'public' ? (
          <Button variant="ghost" size="sm" onClick={() => props.onUnpublish(a)} aria-label={`Unpublish ${a.name}`}>
            Unpublish
          </Button>
        ) : (
          <Button variant="ghost" size="sm" icon={<IconGlobe size={16} />} onClick={() => props.onPublish(a)} aria-label={`Publish ${a.name}`}>
            Publish
          </Button>
        )}
        <Button variant="ghost" size="sm" className="mynx-card__delete" icon={<IconTrash size={16} />} onClick={() => props.onDelete(a)} aria-label={`Delete ${a.name}`}>
          Delete
        </Button>
      </div>
    </Card>
  );
}

function SavedCard({ s, onRemove }: { s: SavedListing; onRemove: (s: SavedListing) => void }) {
  const name = s.listing?.name ?? 'A community Nexoran';
  return (
    <Card as="li" className="mynx-card mynx-card--saved">
      <div className="mynx-card__top">
        <Sigil seed={s.assistantId} size={44} />
        <div className="mynx-card__titles">
          <h3 className="mynx-card__name">{name}</h3>
          <p className="mynx-card__role muted">{s.listing ? `By ${s.listing.creatorName}` : 'No longer public'}</p>
        </div>
        {s.available ? <Badge tone="blue">Community</Badge> : <Badge tone="warn">Unavailable</Badge>}
      </div>
      {s.listing ? <p className="mynx-card__desc">{truncate(s.listing.description, 160)}</p> : null}
      {!s.available ? (
        <p className="mynx-card__meta muted">The creator has unpublished it or deleted it. You can still read your earlier conversations, but you cannot send new messages.</p>
      ) : null}
      <div className="mynx-card__actions">
        <LinkButton to={`/app/nexorans/${s.assistantId}`} variant={s.available ? 'primary' : 'secondary'} size="sm" icon={<IconChat size={16} />} aria-label={`${s.available ? 'Chat with' : 'Open history of'} ${name}`}>
          {s.available ? 'Chat' : 'Open history'}
        </LinkButton>
        <Button variant="ghost" size="sm" onClick={() => onRemove(s)} aria-label={`Remove ${name} from saved`}>
          Remove
        </Button>
      </div>
    </Card>
  );
}

export function MyNexorans() {
  const { backend, toast } = useApp();
  const mine = useAsync(() => backend.listAssistants(), [backend]);
  const saved = useAsync(() => backend.listSaved(), [backend]);
  const [query, setQuery] = useState('');
  const [publishing, setPublishing] = useState<Assistant | null>(null);
  const [unpublishing, setUnpublishing] = useState<Assistant | null>(null);
  const [deleting, setDeleting] = useState<AssistantListItem | null>(null);
  const [removing, setRemoving] = useState<SavedListing | null>(null);

  const list = mine.data;
  const shown = useMemo(() => (list ? (query.trim() ? list.filter((a) => matches(a, query)) : list) : []), [list, query]);

  const header = (
    <PageHeader
      title="My Nexorans"
      subtitle="Everything you have made, and what you saved from the community."
      actions={
        <LinkButton to="/app/create" variant="primary" icon={<IconPlus size={18} />}>
          Create a Nexoran
        </LinkButton>
      }
    />
  );

  let body;
  if (mine.loading && !list) body = <LoadingState label="Loading your Nexorans…" rows={3} />;
  else if (mine.error || !list) body = <ErrorState message={errorMessage(mine.error)} onRetry={mine.reload} />;
  else if (list.length === 0)
    body = (
      <Card padding="lg">
        <EmptyState
          icon={<IconLayers size={28} />}
          title="You have not made a Nexoran yet"
          action={
            <LinkButton to="/app/create" variant="primary" icon={<IconPlus size={18} />}>
              Create your first Nexoran
            </LinkButton>
          }
        >
          Answer a few questions or describe what you need, review the result, and save it. It stays private until you decide to publish it.
        </EmptyState>
      </Card>
    );
  else
    body = (
      <>
        {list.length >= SEARCH_FROM ? (
          <TextInput label="Search your Nexorans" type="search" value={query} onChange={setQuery} placeholder="Name, role or topic" className="mynx-search" />
        ) : null}
        {shown.length === 0 ? (
          <EmptyState title="Nothing matches that search" action={<Button onClick={() => setQuery('')}>Clear the search</Button>}>
            Try a different word, or clear the search to see all {plural(list.length, 'Nexoran')}.
          </EmptyState>
        ) : (
          <ul className="mynx-grid" aria-label="Your Nexorans">
            {shown.map((a) => (
              <NexoranCard key={a.id} a={a} onPublish={setPublishing} onUnpublish={setUnpublishing} onDelete={() => setDeleting(a)} />
            ))}
          </ul>
        )}
      </>
    );

  return (
    <div className="mynx">
      {header}
      {body}

      <section className="mynx-saved" aria-labelledby="mynx-saved-title">
        <h2 id="mynx-saved-title" className="mynx-saved__title">
          Saved from the community
        </h2>
        {saved.loading && !saved.data ? (
          <LoadingState label="Loading saved Nexorans…" />
        ) : saved.error && !saved.data ? (
          <ErrorState title="We couldn’t load your saved Nexorans" message={errorMessage(saved.error)} onRetry={saved.reload} />
        ) : saved.data && saved.data.length > 0 ? (
          <ul className="mynx-grid" aria-label="Saved Nexorans">
            {saved.data.map((s) => (
              <SavedCard key={s.assistantId} s={s} onRemove={setRemoving} />
            ))}
          </ul>
        ) : (
          <Notice tone="info">
            You have not saved any community Nexorans. <LinkButton to="/explore" variant="ghost" size="sm">Explore the community</LinkButton>
          </Notice>
        )}
      </section>

      <PublishDialog
        assistant={publishing}
        onClose={() => setPublishing(null)}
        onPublished={() => {
          setPublishing(null);
          mine.reload();
        }}
      />

      <ConfirmDialog
        open={!!unpublishing}
        title={unpublishing ? `Unpublish “${unpublishing.name}”?` : 'Unpublish'}
        description="It will disappear from Explore. People who saved it will see it as no longer available, but your Nexoran and its conversations stay with you."
        confirmLabel="Unpublish"
        onClose={() => setUnpublishing(null)}
        onConfirm={async () => {
          if (!unpublishing) return;
          await backend.unpublish(unpublishing.id);
          toast('success', `“${unpublishing.name}” is private again.`);
          setUnpublishing(null);
          mine.reload();
        }}
      />

      <ConfirmDialog
        open={!!deleting}
        tone="danger"
        title={deleting ? `Delete “${deleting.name}”?` : 'Delete'}
        description="This cannot be undone."
        confirmLabel="Delete Nexoran"
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          await backend.deleteAssistant(deleting.id);
          toast('success', `“${deleting.name}” was deleted.`);
          setDeleting(null);
          mine.reload();
        }}
      >
        {deleting ? (
          <p>
            Its {plural(deleting.conversationCount, 'conversation')} will be deleted with it
            {deleting.visibility === 'public' ? ', and it will disappear from Explore. People who saved it will see it as unavailable' : ''}.
          </p>
        ) : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={!!removing}
        title={removing ? `Remove “${removing.listing?.name ?? 'this Nexoran'}” from saved?` : 'Remove'}
        description="It leaves your saved list, so you will not be able to open your conversations with it from here. You can save it again from Explore if it is still public."
        confirmLabel="Remove"
        onClose={() => setRemoving(null)}
        onConfirm={async () => {
          if (!removing) return;
          await backend.unsaveListing(removing.assistantId);
          toast('success', 'Removed from your saved Nexorans.');
          setRemoving(null);
          saved.reload();
        }}
      />
    </div>
  );
}
