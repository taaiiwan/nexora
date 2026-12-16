/**
 * Profile, usage, how the data is stored, and deleting the account.
 */
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useApp } from '../app/context.tsx';
import { useAsync } from '../app/hooks.ts';
import { errorMessage, isBackendError } from '../lib/backend.ts';
import { formatDate } from '../lib/format.ts';
import { PROVIDER_SETUP_HELP } from '../lib/provider.ts';
import { validateDisplayName } from '../lib/validation.ts';
import type { FieldErrors } from '../lib/validation.ts';
import { Button, Card, ErrorState, LoadingState, Notice, PageHeader, TextInput } from '../components/ui.tsx';
import { ConfirmDialog } from '../components/nexoran.tsx';
import { focusFirstInvalid } from '../components/form.ts';

function ProfileCard() {
  const { backend, session, toast } = useApp();
  const user = session?.user;
  const [name, setName] = useState(user?.displayName ?? '');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => setName(user?.displayName ?? ''), [user?.displayName]);
  const changed = name.trim() !== (user?.displayName ?? '');

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const v = validateDisplayName(name);
    if (!v.ok) {
      setErrors(v.errors);
      focusFirstInvalid(e.currentTarget);
      return;
    }
    setErrors({});
    setFormError(null);
    setBusy(true);
    try {
      await backend.updateProfile({ displayName: v.value });
      toast('success', 'Your name was updated.');
    } catch (err) {
      if (isBackendError(err) && err.code === 'invalid' && err.fields) setErrors(err.fields);
      else setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card as="section" padding="lg" className="settings-card" aria-labelledby="settings-profile">
      <h2 id="settings-profile">Profile</h2>
      <form className="stack" onSubmit={(e) => void submit(e)} noValidate>
        {formError ? <Notice tone="error">{formError}</Notice> : null}
        <TextInput label="Your name" value={name} onChange={setName} error={errors.displayName} autoComplete="name" hint="Shown in the app. It is not shown to the community unless you choose it when publishing." required />
        <TextInput label="Email" value={user?.email ?? ''} onChange={() => undefined} disabled hint="Your sign-in address. It is never shown to other people." />
        <div>
          <Button type="submit" variant="primary" loading={busy} disabled={!changed}>
            Save changes
          </Button>
        </div>
      </form>
    </Card>
  );
}

function UsageCard() {
  const { backend } = useApp();
  const usage = useAsync(() => backend.getUsage(), [backend]);
  return (
    <Card as="section" padding="lg" className="settings-card" aria-labelledby="settings-usage">
      <h2 id="settings-usage">Usage</h2>
      {usage.loading && !usage.data ? (
        <LoadingState label="Loading usage…" />
      ) : usage.error || !usage.data ? (
        <ErrorState title="We couldn’t load your usage" message={errorMessage(usage.error)} onRetry={usage.reload} />
      ) : (
        <>
          <dl className="settings-facts">
            <div>
              <dt>Nexorans</dt>
              <dd>
                {usage.data.assistants} of {usage.data.maxAssistants}
              </dd>
            </div>
            <div>
              <dt>Messages in the last 24 hours</dt>
              <dd>{usage.data.messages24h.toLocaleString('en-GB')}</dd>
            </div>
            <div>
              <dt>Characters sent in the last 24 hours</dt>
              <dd>{usage.data.characters24h.toLocaleString('en-GB')}</dd>
            </div>
          </dl>
          <p className="muted settings-note">Usage is counted in messages and characters. Cost is not measured in this build.</p>
        </>
      )}
    </Card>
  );
}

function DataCard() {
  const { backend, provider } = useApp();
  return (
    <Card as="section" padding="lg" className="settings-card" aria-labelledby="settings-data">
      <h2 id="settings-data">Where your data lives</h2>
      {__NEXORA_DEMO__ && backend.mode === 'demo' ? (
        <Notice tone="info" title="Demo mode">
          Your account and everything you make are stored in this browser only. Nothing is sent to a server, and it is not secure storage. Using another browser or clearing site data means starting again.
        </Notice>
      ) : (
        <p>Your data is stored in your Nexora account.</p>
      )}
      <h3 className="settings-sub">AI replies</h3>
      {__NEXORA_DEMO__ && provider.kind === 'demo' ? (
        <p>Replies are demo replies written from templates, and each one is labelled. No AI model is involved yet.</p>
      ) : provider.kind === 'unconfigured' ? (
        <p>{PROVIDER_SETUP_HELP}</p>
      ) : (
        <p>Replies come from the model provider connected on the server ({provider.label}).</p>
      )}
    </Card>
  );
}

function DeleteCard() {
  const { session, deleteAccount } = useApp();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const email = session?.user.email ?? '';
  useEffect(() => {
    if (open) setTyped('');
  }, [open]);
  const matches = typed.trim().toLowerCase() === email.toLowerCase();

  return (
    <Card as="section" padding="lg" className="settings-card settings-card--danger" aria-labelledby="settings-delete">
      <h2 id="settings-delete">Delete your account</h2>
      <p>
        This removes your account, all of your Nexorans and their conversations, the community Nexorans you saved, and anything you published. It cannot be undone.
      </p>
      <div>
        <Button variant="danger" onClick={() => setOpen(true)}>
          Delete my account…
        </Button>
      </div>
      <ConfirmDialog
        open={open}
        tone="danger"
        title="Delete your account?"
        description="Everything in it will be removed immediately."
        confirmLabel="Delete account and everything in it"
        canConfirm={matches}
        onClose={() => setOpen(false)}
        onConfirm={async () => {
          await deleteAccount();
        }}
      >
        <TextInput label={`Type ${email} to confirm`} value={typed} onChange={setTyped} autoComplete="off" spellCheck={false} />
      </ConfirmDialog>
    </Card>
  );
}

export function Settings() {
  const { session } = useApp();
  const since = session?.user.createdAt ? formatDate(session.user.createdAt) : '';
  return (
    <div className="settings">
      <PageHeader title="Settings" subtitle={since ? `Your account, created ${since}.` : 'Your account.'} />
      <div className="settings-grid">
        <ProfileCard />
        <UsageCard />
        <DataCard />
        <DeleteCard />
      </div>
    </div>
  );
}
