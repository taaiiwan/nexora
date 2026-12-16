/**
 * The signed-in home: where things stand (real numbers from the person's own
 * account), what to pick up, and what to do next. Nothing here is invented.
 */
import { useApp } from '../app/context.tsx';
import { useAsync } from '../app/hooks.ts';
import { errorMessage } from '../lib/backend.ts';
import type { AssistantListItem } from '../lib/backend.ts';
import { plural, timeAgo, truncate } from '../lib/format.ts';
import { PROVIDER_SETUP_HELP } from '../lib/provider.ts';
import type { SavedListing } from '../lib/types.ts';
import { Sigil } from '../components/Sigil.tsx';
import { Badge, Card, EmptyState, ErrorState, Link, LinkButton, LoadingState, Notice, PageHeader } from '../components/ui.tsx';
import { VisibilityBadge } from '../components/nexoran.tsx';
import { IconArrowRight, IconCompass, IconEdit, IconLayers, IconPlus } from '../components/icons.tsx';

function ProviderNotice() {
  const { provider } = useApp();
  if (provider.kind === 'unconfigured') {
    return (
      <Notice tone="warn" title="No AI provider is connected">
        {PROVIDER_SETUP_HELP}
      </Notice>
    );
  }
  if (__NEXORA_DEMO__ && provider.kind === 'demo') {
    return (
      <Notice tone="info" title="Replies are demo replies">
        In this build, Nexoran replies are written from templates and are always labelled as demo replies. Real AI replies need a model provider connected on the server.
      </Notice>
    );
  }
  return null;
}

const lastActive = (a: AssistantListItem): number => new Date(a.lastMessageAt ?? a.updatedAt).getTime();

function RecentRow({ a }: { a: AssistantListItem }) {
  return (
    <li>
      <Link to={`/app/nexorans/${a.id}`} className="dash-row">
        <Sigil seed={a.id} size={40} />
        <span className="dash-row__main">
          <span className="dash-row__name">{a.name}</span>
          <span className="dash-row__sub muted">{truncate(a.role || a.description, 80)}</span>
        </span>
        <span className="dash-row__meta muted">{a.lastMessageAt ? `Last chat ${timeAgo(a.lastMessageAt)}` : 'No chats yet'}</span>
        <IconArrowRight size={18} className="dash-row__go" />
      </Link>
    </li>
  );
}

function SavedRow({ s }: { s: SavedListing }) {
  const name = s.listing?.name ?? 'A community Nexoran';
  return (
    <li>
      <Link to={`/app/nexorans/${s.assistantId}`} className="dash-row">
        <Sigil seed={s.assistantId} size={40} />
        <span className="dash-row__main">
          <span className="dash-row__name">{name}</span>
          <span className="dash-row__sub muted">{s.listing ? `By ${s.listing.creatorName}` : 'No longer public'}</span>
        </span>
        <span className="dash-row__meta">{s.available ? null : <Badge tone="warn">Unavailable</Badge>}</span>
        <IconArrowRight size={18} className="dash-row__go" />
      </Link>
    </li>
  );
}

function Stat(props: { label: string; value: string; note?: string }) {
  return (
    <Card as="li" className="dash-stat">
      <p className="dash-stat__value">{props.value}</p>
      <p className="dash-stat__label">{props.label}</p>
      {props.note ? <p className="dash-stat__note muted">{props.note}</p> : null}
    </Card>
  );
}

export function Dashboard() {
  const { backend, session } = useApp();
  const first = (session?.user.displayName ?? '').trim().split(/\s+/)[0] || 'there';
  const data = useAsync(async () => {
    const [list, usage, saved] = await Promise.all([backend.listAssistants(), backend.getUsage(), backend.listSaved()]);
    return { list, usage, saved };
  }, [backend]);

  const header = (
    <PageHeader
      title={`Welcome, ${first}`}
      subtitle="Your Nexorans, organised in one place."
      documentTitle="Dashboard"
      actions={
        <LinkButton to="/app/create" variant="primary" icon={<IconPlus size={18} />}>
          Create a Nexoran
        </LinkButton>
      }
    />
  );

  if (data.loading && !data.data) {
    return (
      <div className="dash">
        {header}
        <LoadingState label="Loading your workspace…" rows={3} />
      </div>
    );
  }
  if (data.error || !data.data) {
    return (
      <div className="dash">
        {header}
        <ErrorState message={errorMessage(data.error)} onRetry={data.reload} />
      </div>
    );
  }

  const { list, usage, saved } = data.data;
  const recent = [...list].sort((a, b) => lastActive(b) - lastActive(a)).slice(0, 4);

  return (
    <div className="dash">
      {header}
      <ProviderNotice />

      <ul className="dash-stats" aria-label="Your workspace in numbers">
        <Stat label={usage.assistants === 1 ? 'Nexoran' : 'Nexorans'} value={`${usage.assistants} of ${usage.maxAssistants}`} note="Your limit per account" />
        <Stat label="Messages sent in the last 24 hours" value={usage.messages24h.toLocaleString('en-GB')} />
        <Stat label="Saved from the community" value={saved.length.toLocaleString('en-GB')} />
      </ul>

      {list.length === 0 ? (
        <Card padding="lg" className="dash-start">
          <EmptyState
            icon={<IconLayers size={28} />}
            title="Create your first Nexoran"
            action={
              <>
                <LinkButton to="/app/create/guided" variant="primary" icon={<IconEdit size={18} />}>
                  Answer six short questions
                </LinkButton>
                <LinkButton to="/app/create/describe" variant="secondary">
                  Describe it in your own words
                </LinkButton>
              </>
            }
          >
            A Nexoran is an AI assistant shaped for one job: a role, what it knows, how it talks and what it should avoid. Both routes end at the same review screen, where you can change anything before saving.
          </EmptyState>
        </Card>
      ) : (
        <section className="dash-section" aria-labelledby="dash-recent">
          <div className="dash-section__head">
            <h2 id="dash-recent">Pick up where you left off</h2>
            <Link to="/app/nexorans" className="dash-section__all">
              All {plural(list.length, 'Nexoran')}
            </Link>
          </div>
          <ul className="dash-list">
            {recent.map((a) => (
              <RecentRow key={a.id} a={a} />
            ))}
          </ul>
        </section>
      )}

      {saved.length > 0 ? (
        <section className="dash-section" aria-labelledby="dash-saved">
          <div className="dash-section__head">
            <h2 id="dash-saved">Saved from the community</h2>
          </div>
          <ul className="dash-list">
            {saved.slice(0, 3).map((s) => (
              <SavedRow key={s.assistantId} s={s} />
            ))}
          </ul>
        </section>
      ) : null}

      <section className="dash-section" aria-labelledby="dash-explore">
        <Card className="dash-explore">
          <div>
            <h2 id="dash-explore">Find a Nexoran someone else made</h2>
            <p className="muted">Browse what people have chosen to publish. Saving one lets you chat with it without seeing how it is set up.</p>
          </div>
          <LinkButton to="/explore" variant="secondary" icon={<IconCompass size={18} />}>
            Explore the community
          </LinkButton>
        </Card>
      </section>
    </div>
  );
}
