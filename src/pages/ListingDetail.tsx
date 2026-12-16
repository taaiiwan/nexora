/**
 * One published Nexoran, as the community sees it. Shows only PublicListing
 * fields: never instructions, notes, knowledge text or the owner's id.
 */
import { useEffect, useId, useState } from 'react';
import type { FormEvent } from 'react';
import { useApp } from '../app/context.tsx';
import { useAsync, useDocumentTitle } from '../app/hooks.ts';
import { navigate, withNext } from '../app/router.ts';
import { errorMessage, isBackendError } from '../lib/backend.ts';
import { formatDate } from '../lib/format.ts';
import { TONE_LABELS } from '../lib/labels.ts';
import { CAPABILITY_LABELS, LIMITS, REPORT_REASONS } from '../lib/types.ts';
import type { PublicListing, ReportReason } from '../lib/types.ts';
import { validateReport } from '../lib/validation.ts';
import type { FieldErrors } from '../lib/validation.ts';
import { Avatar, Badge, Button, Dialog, ErrorState, LinkButton, LoadingState, Notice, RadioChips, TextArea } from '../components/ui.tsx';
import { ConfirmDialog } from '../components/nexoran.tsx';
import { CreatorLine, saveLabel } from '../components/listing.tsx';
import { IconArrowLeft, IconBookmark, IconChat, IconEdit, IconFlag } from '../components/icons.tsx';

const REASON_LABELS: Record<ReportReason, string> = {
  spam: 'Spam or misleading',
  harmful: 'Harmful or unsafe',
  impersonation: 'Pretends to be someone else',
  'private-info': 'Shares private information',
  other: 'Something else',
};

function ReportDialog(props: { listing: PublicListing; open: boolean; onClose: () => void }) {
  const { backend, toast } = useApp();
  const formId = useId();
  const [reason, setReason] = useState<ReportReason | ''>('');
  const [details, setDetails] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (props.open) {
      setReason('');
      setDetails('');
      setErrors({});
      setFormError(null);
      setBusy(false);
    }
  }, [props.open]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const v = validateReport({ reason, details });
    if (!v.ok) {
      setErrors(v.errors);
      return;
    }
    setErrors({});
    setFormError(null);
    setBusy(true);
    try {
      await backend.reportListing(props.listing.id, { reason: v.value.reason, details: v.value.details });
      toast('success', __NEXORA_DEMO__ && backend.mode === 'demo' ? 'Report recorded. In this demo it stays in this browser; nobody at Nexora receives it.' : 'Thanks. Your report has been recorded.');
      props.onClose();
    } catch (err) {
      if (isBackendError(err) && err.code === 'invalid' && err.fields) setErrors(err.fields);
      else setFormError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={props.open}
      onClose={() => {
        if (!busy) props.onClose();
      }}
      title={`Report “${props.listing.name}”`}
      description="Tell us what is wrong. You will not be named to its creator."
      footer={
        <>
          <Button variant="ghost" onClick={props.onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form={formId} variant="primary" loading={busy}>
            Send report
          </Button>
        </>
      }
    >
      <form id={formId} className="stack" onSubmit={(e) => void submit(e)} noValidate>
        {formError ? <Notice tone="error">{formError}</Notice> : null}
        <RadioChips<ReportReason>
          legend="Reason"
          value={reason}
          onChange={(v) => {
            setReason(v);
            setErrors((x) => ({ ...x, reason: '' }));
          }}
          options={REPORT_REASONS.map((r) => ({ value: r, label: REASON_LABELS[r] }))}
          error={errors.reason}
        />
        <TextArea
          label="Details"
          optional
          value={details}
          onChange={(v) => {
            setDetails(v);
            setErrors((x) => ({ ...x, details: '' }));
          }}
          error={errors.details}
          rows={3}
          maxLength={LIMITS.reportDetails + 100}
          showCount
          hint="What did you see? Do not include passwords or other private information."
        />
      </form>
    </Dialog>
  );
}

function Facts({ listing }: { listing: PublicListing }) {
  const saved = saveLabel(listing.saveCount);
  return (
    <dl className="listing-facts">
      <div>
        <dt>Published</dt>
        <dd>{formatDate(listing.publishedAt)}</dd>
      </div>
      <div>
        <dt>Category</dt>
        <dd>{listing.category}</dd>
      </div>
      {saved ? (
        <div>
          <dt>Saved</dt>
          <dd>{saved.replace('Saved ', '')}</dd>
        </div>
      ) : null}
    </dl>
  );
}

/** Keyed by id so that moving from one listing to another never shows the previous one while loading. */
export function ListingDetail(props: { id: string }) {
  return <ListingPage key={props.id} id={props.id} />;
}

function ListingPage(props: { id: string }) {
  const { backend, session, toast } = useApp();
  const id = props.id;
  const listing = useAsync(() => backend.getListing(id), [backend, id]);
  const userId = session?.user.id ?? '';
  const me = useAsync(async () => {
    if (!userId) return { own: false, saved: false };
    const [mine, saved] = await Promise.all([backend.listAssistants(), backend.listSaved()]);
    return { own: mine.some((a) => a.id === id), saved: saved.some((s) => s.assistantId === id && s.available) };
  }, [backend, userId, id]);
  const [busy, setBusy] = useState<'save' | 'chat' | 'unsave' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const [removing, setRemoving] = useState(false);
  useDocumentTitle(listing.data?.name ?? 'Nexoran');

  if (listing.loading && !listing.data) {
    return (
      <div className="container listing-page">
        <LoadingState page label="Loading…" rows={3} />
      </div>
    );
  }
  if (!listing.data) {
    const gone = isBackendError(listing.error) && listing.error.code === 'not_found';
    return (
      <div className="container listing-page">
        <ErrorState
          page
          title={gone ? 'This Nexoran isn’t available' : 'We couldn’t open this Nexoran'}
          message={gone ? 'It may have been unpublished or deleted by its creator.' : errorMessage(listing.error)}
          onRetry={gone ? undefined : listing.reload}
          action={
            <LinkButton to="/explore" variant="secondary">
              Back to Explore
            </LinkButton>
          }
        />
      </div>
    );
  }

  const l = listing.data;
  const here = `/explore/${encodeURIComponent(l.id)}`;
  const state = me.data;

  async function save(thenChat: boolean) {
    if (busy) return;
    setBusy(thenChat ? 'chat' : 'save');
    setActionError(null);
    try {
      await backend.saveListing(l.id);
      if (thenChat) {
        navigate(`/app/nexorans/${encodeURIComponent(l.id)}`);
        return;
      }
      toast('success', `“${l.name}” is saved. Find it in My Nexorans.`);
      me.reload();
      listing.reload();
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="container listing-page">
      <nav aria-label="Breadcrumb" className="listing-back">
        <LinkButton to="/explore" variant="ghost" size="sm" icon={<IconArrowLeft size={16} />}>
          Explore
        </LinkButton>
      </nav>

      <header className="listing-hero">
        <Avatar name={l.name} size={64} />
        <div className="listing-hero__text">
          <h1 tabIndex={-1} data-page-title="">
            {l.name}
          </h1>
          <p className="muted listing-hero__role">{l.role}</p>
          <p className="listing-hero__meta">
            <Badge tone="accent">{l.category}</Badge>
            <CreatorLine listing={l} />
          </p>
        </div>
      </header>

      <div className="listing-layout">
        <div className="listing-main">
          <p className="listing-lead">{l.description}</p>

          <section className="listing-section" aria-labelledby="ls-purpose">
            <h2 id="ls-purpose">What it is for</h2>
            <p>{l.purpose}</p>
          </section>

          {l.expertise.length ? (
            <section className="listing-section" aria-labelledby="ls-strong">
              <h2 id="ls-strong">Strong in</h2>
              <ul className="listing-tags">
                {l.expertise.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className="listing-section" aria-labelledby="ls-voice">
            <h2 id="ls-voice">How it communicates</h2>
            <ul className="listing-tags">
              {l.personality.map((t) => (
                <li key={t}>{TONE_LABELS[t]?.label ?? t}</li>
              ))}
            </ul>
          </section>

          {l.capabilities.length ? (
            <section className="listing-section" aria-labelledby="ls-can">
              <h2 id="ls-can">What it is set up to do</h2>
              <ul className="listing-plain">
                {l.capabilities.map((c) => (
                  <li key={c}>{CAPABILITY_LABELS[c] ?? c}</li>
                ))}
              </ul>
              <p className="muted listing-note">Text in, text out. Tools, files and web access are planned, not built.</p>
            </section>
          ) : null}

          <Notice tone="info" title="What you are not shown">
            Its instructions, notes and background knowledge stay with its creator. Saving a Nexoran keeps a reference to it, not a copy. If its creator unpublishes or deletes it, you can still read your conversations but not add to them.
          </Notice>
        </div>

        <aside className="listing-side" aria-label="Actions">
          <div className="listing-actions">
            {actionError ? <Notice tone="error">{actionError}</Notice> : null}
            {!session ? (
              <>
                <p className="muted">Sign in to save this Nexoran and chat with it.</p>
                <LinkButton to={withNext('/signin', here)} variant="primary">
                  Sign in to save
                </LinkButton>
                <LinkButton to={withNext('/signup', here)} variant="secondary">
                  Create an account
                </LinkButton>
              </>
            ) : me.loading && !state ? (
              <LoadingState label="Checking…" />
            ) : state?.own ? (
              <>
                <Notice tone="info">This is one of your Nexorans.</Notice>
                <LinkButton to={`/app/nexorans/${encodeURIComponent(l.id)}`} variant="primary" icon={<IconChat size={18} />}>
                  Open chat
                </LinkButton>
                <LinkButton to={`/app/nexorans/${encodeURIComponent(l.id)}/edit`} variant="secondary" icon={<IconEdit size={18} />}>
                  Edit
                </LinkButton>
              </>
            ) : state?.saved ? (
              <>
                <p className="listing-saved">
                  <IconBookmark size={16} /> Saved
                </p>
                <LinkButton to={`/app/nexorans/${encodeURIComponent(l.id)}`} variant="primary" icon={<IconChat size={18} />}>
                  Chat
                </LinkButton>
                <Button variant="ghost" onClick={() => setRemoving(true)}>
                  Remove from saved
                </Button>
              </>
            ) : (
              <>
                <Button variant="primary" icon={<IconChat size={18} />} loading={busy === 'chat'} onClick={() => void save(true)}>
                  Save and chat
                </Button>
                <Button variant="secondary" icon={<IconBookmark size={18} />} loading={busy === 'save'} onClick={() => void save(false)}>
                  Save for later
                </Button>
              </>
            )}
          </div>

          <Facts listing={l} />

          {session && state && !state.own ? (
            <Button variant="ghost" size="sm" icon={<IconFlag size={16} />} onClick={() => setReporting(true)} className="listing-report">
              Report this Nexoran
            </Button>
          ) : null}
        </aside>
      </div>

      <ReportDialog listing={l} open={reporting} onClose={() => setReporting(false)} />
      <ConfirmDialog
        open={removing}
        title={`Remove “${l.name}” from saved?`}
        description="It leaves your saved list, so you will not be able to open your conversations with it from here. You can save it again if it is still public."
        confirmLabel="Remove from saved"
        onClose={() => setRemoving(false)}
        onConfirm={async () => {
          await backend.unsaveListing(l.id);
          setRemoving(false);
          toast('success', 'Removed from your saved Nexorans.');
          me.reload();
          listing.reload();
        }}
      />
    </div>
  );
}
