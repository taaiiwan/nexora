/**
 * Pieces shared by the screens that list or manage Nexorans: a confirmation
 * dialog, the publish dialog (the one place a Nexoran becomes public) and the
 * visibility badge.
 */
import { useEffect, useId, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { useApp } from '../app/context.tsx';
import { errorMessage, isBackendError } from '../lib/backend.ts';
import { CATEGORIES } from '../lib/types.ts';
import type { Assistant, Category } from '../lib/types.ts';
import { validatePublish } from '../lib/validation.ts';
import type { FieldErrors } from '../lib/validation.ts';
import { Badge, Button, Checkbox, Dialog, Notice, Select, TextInput } from './ui.tsx';
import { IconGlobe, IconLock } from './icons.tsx';

export function VisibilityBadge({ visibility }: { visibility: Assistant['visibility'] }) {
  return visibility === 'public' ? (
    <Badge tone="blue">
      <IconGlobe size={12} /> Public
    </Badge>
  ) : (
    <Badge>
      <IconLock size={12} /> Private
    </Badge>
  );
}

// ---------------------------------------------------------------------------
// Confirmation
// ---------------------------------------------------------------------------

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description?: string;
  children?: ReactNode;
  confirmLabel: string;
  /** `danger` for anything that cannot be undone. */
  tone?: 'danger' | 'primary';
  onConfirm: () => Promise<void>;
  onClose: () => void;
  /** Extra condition before the confirm button is enabled (for example a typed confirmation). */
  canConfirm?: boolean;
}

/** Asks before doing something that matters. Shows the failure inside the dialog so nothing is lost. */
export function ConfirmDialog(props: ConfirmDialogProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (props.open) {
      setBusy(false);
      setError(null);
    }
  }, [props.open]);

  async function go() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await props.onConfirm();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={props.open}
      onClose={() => {
        if (!busy) props.onClose();
      }}
      title={props.title}
      description={props.description}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={props.onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant={props.tone === 'danger' ? 'danger' : 'primary'} onClick={() => void go()} loading={busy} disabled={props.canConfirm === false}>
            {props.confirmLabel}
          </Button>
        </>
      }
    >
      <div className="stack">
        {error ? <Notice tone="error">{error}</Notice> : null}
        {props.children}
      </div>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Publish
// ---------------------------------------------------------------------------

const PUBLIC_FIELDS = ['Name, description, role and purpose', 'Category, expertise, tone and capabilities', 'The creator name you choose below'];
const PRIVATE_FIELDS = ['Instructions, dos and don’ts, style notes and knowledge', 'Your conversations', 'Your email address and account'];

/**
 * The one place a Nexoran becomes public. Says exactly what will and will not be
 * shown, and requires an explicit confirmation each time.
 */
export function PublishDialog(props: { assistant: Assistant | null; onClose: () => void; onPublished: (assistant: Assistant) => void }) {
  const { backend, session, toast } = useApp();
  const formId = useId();
  const a = props.assistant;
  const [category, setCategory] = useState<Category | ''>('');
  const [creatorName, setCreatorName] = useState('');
  const [ack, setAck] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!a) return;
    setCategory(a.category ?? '');
    setCreatorName(session?.user.displayName ?? '');
    setAck(false);
    setErrors({});
    setFormError(null);
    setBusy(false);
    // Reset whenever a different Nexoran is offered for publishing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a?.id]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!a || busy) return;
    const v = validatePublish({ category, creatorName, acknowledged: ack });
    if (!v.ok) {
      setErrors(v.errors);
      return;
    }
    setErrors({});
    setFormError(null);
    setBusy(true);
    try {
      await backend.publish(a.id, v.value);
      toast('success', `“${a.name}” is now public. It appears in Explore.`);
      props.onPublished(a);
    } catch (err) {
      if (isBackendError(err) && err.code === 'invalid' && err.fields) setErrors(err.fields);
      else setFormError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={!!a}
      onClose={() => {
        if (!busy) props.onClose();
      }}
      title={a ? `Publish “${a.name}”` : 'Publish'}
      description="Publishing shares this Nexoran with everyone who uses Nexora. You can unpublish it at any time."
      footer={
        <>
          <Button variant="ghost" onClick={props.onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form={formId} variant="primary" loading={busy}>
            Publish
          </Button>
        </>
      }
    >
      <form id={formId} className="stack publish-form" onSubmit={(e) => void submit(e)} noValidate>
        {formError ? <Notice tone="error">{formError}</Notice> : null}
        <div className="publish-split">
          <div>
            <h3 className="publish-split__title">People will see</h3>
            <ul className="publish-split__list">
              {PUBLIC_FIELDS.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="publish-split__title">Stays private</h3>
            <ul className="publish-split__list">
              {PRIVATE_FIELDS.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </div>
        </div>
        <Select<Category>
          label="Category"
          value={category}
          onChange={setCategory}
          options={CATEGORIES.map((c) => ({ value: c, label: c }))}
          placeholder="Choose a category"
          error={errors.category}
          required
        />
        <TextInput
          label="Creator name shown to others"
          value={creatorName}
          onChange={setCreatorName}
          error={errors.creatorName}
          hint="Never your email address."
          required
        />
        <Checkbox label="I understand this Nexoran and the details above will be public." checked={ack} onChange={setAck} error={errors.acknowledged} />
      </form>
    </Dialog>
  );
}
