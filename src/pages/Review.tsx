/**
 * The shared review screen. Guided and free-text creation both land here to
 * review, edit and save a draft; the same form edits a saved Nexoran.
 */
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../app/context.tsx';
import { useAsync } from '../app/hooks.ts';
import { navigate } from '../app/router.ts';
import { errorMessage, isBackendError } from '../lib/backend.ts';
import { DRAFTER_NOTE, composeInstructions } from '../lib/drafter.ts';
import { clearDrafts, coerceConfig, readReviewDraft, writeReviewDraft } from '../lib/drafts.ts';
import type { ReviewSource } from '../lib/drafts.ts';
import { safeStorage } from '../lib/storage.ts';
import { LIMITS } from '../lib/types.ts';
import type { Assistant, AssistantConfig } from '../lib/types.ts';
import { validateAssistantConfig } from '../lib/validation.ts';
import type { FieldErrors } from '../lib/validation.ts';
import { Button, EmptyState, ErrorState, LinkButton, LoadingState, Notice, PageHeader, TextArea, TextInput } from '../components/ui.tsx';
import { CapabilityPicker, ReplyFormatPicker, ReplyLengthPicker, TagsInput, TonePicker } from '../components/fields.tsx';
import { ConfirmDialog, VisibilityBadge } from '../components/nexoran.tsx';
import { focusFirstInvalid } from '../components/form.ts';

interface FormProps {
  mode: 'create' | 'edit';
  initial: AssistantConfig;
  source?: ReviewSource;
  existing?: Assistant;
}

function ReviewForm({ mode, initial, source, existing }: FormProps) {
  const { backend, toast } = useApp();
  const storage = safeStorage('session');
  const [config, setConfig] = useState<AssistantConfig>(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmRebuild, setConfirmRebuild] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const first = useRef(true);

  // In create mode, keep edits so a refresh does not lose them.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (mode === 'create') writeReviewDraft(storage, { source: source ?? 'guided', config });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config]);

  const set = <K extends keyof AssistantConfig>(key: K, value: AssistantConfig[K]) => {
    setConfig((c) => ({ ...c, [key]: value }));
    if (errors[key as string]) setErrors((e) => ({ ...e, [key]: '' }));
  };

  async function save() {
    if (busy) return;
    const v = validateAssistantConfig(config);
    if (!v.ok) {
      setErrors(v.errors);
      setFormError(null);
      focusFirstInvalid(formRef.current);
      return;
    }
    setErrors({});
    setFormError(null);
    setBusy(true);
    try {
      const saved = mode === 'create' ? await backend.createAssistant(v.value) : await backend.updateAssistant(existing?.id ?? '', v.value);
      if (mode === 'create') clearDrafts(storage);
      toast('success', mode === 'create' ? `“${saved.name}” was saved. Say hello.` : `Changes to “${saved.name}” were saved.`);
      navigate(`/app/nexorans/${saved.id}`);
    } catch (err) {
      if (isBackendError(err) && err.code === 'invalid' && err.fields) {
        setErrors(err.fields);
        focusFirstInvalid(formRef.current);
      } else {
        setFormError(errorMessage(err));
      }
      setBusy(false);
    }
  }

  const problems = Object.values(errors).filter(Boolean).length;
  const instructionsEdited = config.instructions.trim() !== '' && config.instructions.trim() !== composeInstructions(config).trim();

  return (
    <>
      <form
        ref={formRef}
        className="review"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        noValidate
      >
        {mode === 'create' ? <Notice tone="info">{DRAFTER_NOTE}</Notice> : null}
        {existing?.visibility === 'public' ? (
          <Notice tone="warn" title="This Nexoran is public">
            Saving changes what the community sees straight away: its name, description, role, purpose, expertise, tone and capabilities. Instructions and everything else stay private.
          </Notice>
        ) : null}
        {problems > 0 ? (
          <Notice tone="error" title={`${problems === 1 ? 'One thing needs' : `${problems} things need`} fixing before you can save`}>
            The fields are marked below.
          </Notice>
        ) : null}
        {formError ? (
          <Notice tone="error" title="We couldn’t save it">
            {formError}
          </Notice>
        ) : null}

        <section className="review-section" aria-labelledby="rev-identity">
          <h2 id="rev-identity">Who it is</h2>
          <TextInput label="Name" value={config.name} onChange={(v) => set('name', v)} error={errors.name} hint={`${LIMITS.nameMin}–${LIMITS.nameMax} characters.`} required />
          <TextInput label="Role" value={config.role} onChange={(v) => set('role', v)} error={errors.role} hint="For example: Patient maths tutor." required />
          <TextArea label="Description" value={config.description} onChange={(v) => set('description', v)} error={errors.description} rows={2} maxLength={LIMITS.description + 100} showCount hint="One or two sentences. This is what other people see if you publish it." required />
          <TextArea label="Purpose" value={config.purpose} onChange={(v) => set('purpose', v)} error={errors.purpose} rows={3} hint="What it should help with." required />
          <TextInput label="Who it is for" value={config.audience} onChange={(v) => set('audience', v)} error={errors.audience} optional />
        </section>

        <section className="review-section" aria-labelledby="rev-knowledge">
          <h2 id="rev-knowledge">What it knows</h2>
          <TextArea label="Background it should rely on" value={config.knowledge} onChange={(v) => set('knowledge', v)} error={errors.knowledge} rows={4} optional />
          <TagsInput label="Topics it is strong in" value={config.expertise} onChange={(t) => set('expertise', t)} error={errors.expertise} />
        </section>

        <section className="review-section" aria-labelledby="rev-voice">
          <h2 id="rev-voice">How it communicates</h2>
          <TonePicker values={config.personality} onChange={(v) => set('personality', v)} error={errors.personality} />
          <ReplyLengthPicker value={config.replyLength} onChange={(v) => set('replyLength', v)} error={errors.replyLength} />
          <ReplyFormatPicker value={config.replyFormat} onChange={(v) => set('replyFormat', v)} error={errors.replyFormat} />
          <TextArea label="Style notes" value={config.styleNotes} onChange={(v) => set('styleNotes', v)} error={errors.styleNotes} rows={2} optional />
        </section>

        <section className="review-section" aria-labelledby="rev-rules">
          <h2 id="rev-rules">What it does and avoids</h2>
          <TextArea label="Always do" value={config.dos} onChange={(v) => set('dos', v)} error={errors.dos} rows={3} optional />
          <TextArea label="Never do" value={config.donts} onChange={(v) => set('donts', v)} error={errors.donts} rows={3} optional />
          <CapabilityPicker values={config.capabilities} onChange={(v) => set('capabilities', v)} />
        </section>

        <section className="review-section" aria-labelledby="rev-instructions">
          <h2 id="rev-instructions">Instructions</h2>
          <TextArea
            label="Instructions the Nexoran follows"
            value={config.instructions}
            onChange={(v) => set('instructions', v)}
            error={errors.instructions}
            rows={12}
            hint="Written from the fields above. Editing the fields does not change this text; use “Rebuild from my answers” to write it again. Instructions are private, even if you publish."
            required
          />
          <div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                if (instructionsEdited) setConfirmRebuild(true);
                else set('instructions', composeInstructions(config));
              }}
            >
              Rebuild from my answers
            </Button>
          </div>
          <p className="review-model muted">
            <strong>Model:</strong> Nexora default, chosen on the server. Choosing a different model for each Nexoran is planned, not built.
          </p>
        </section>

        <div className="review-savebar">
          <div className="review-savebar__inner">
            {existing ? (
              <>
                <VisibilityBadge visibility={existing.visibility} />
                <LinkButton to={`/app/nexorans/${existing.id}`} variant="ghost">
                  Cancel
                </LinkButton>
              </>
            ) : (
              <LinkButton to={source === 'describe' ? '/app/create/describe' : '/app/create/guided'} variant="ghost">
                Back to {source === 'describe' ? 'my description' : 'the questions'}
              </LinkButton>
            )}
            <Button type="submit" variant="primary" loading={busy}>
              {mode === 'create' ? 'Save Nexoran' : 'Save changes'}
            </Button>
          </div>
        </div>
      </form>

      <ConfirmDialog
        open={confirmRebuild}
        title="Replace the instructions?"
        description="You have edited the instructions by hand. Rebuilding writes them again from the fields above and discards your edits."
        confirmLabel="Rebuild and replace"
        onClose={() => setConfirmRebuild(false)}
        onConfirm={async () => {
          set('instructions', composeInstructions(config));
          setConfirmRebuild(false);
        }}
      />
    </>
  );
}

/** Keyed so that moving between Nexorans never shows the previous one's data while loading. */
export function Review(props: { mode: 'create' | 'edit'; id?: string }) {
  return <ReviewScreen key={`${props.mode}:${props.id ?? ''}`} mode={props.mode} id={props.id} />;
}

function ReviewScreen(props: { mode: 'create' | 'edit'; id?: string }) {
  const { backend } = useApp();
  const storage = safeStorage('session');
  const id = props.id ?? '';
  const existing = useAsync(() => (props.mode === 'edit' ? backend.getAssistant(id) : Promise.resolve(null)), [backend, props.mode, id]);

  if (props.mode === 'create') {
    const draft = readReviewDraft(storage);
    if (!draft) {
      return (
        <div className="create create--narrow">
          <PageHeader title="Review your Nexoran" />
          <EmptyState
            title="There is nothing to review yet"
            action={
              <>
                <LinkButton to="/app/create/guided" variant="primary">
                  Answer the questions
                </LinkButton>
                <LinkButton to="/app/create/describe" variant="secondary">
                  Write a description
                </LinkButton>
              </>
            }
          >
            Start with the questions or a written description and your draft will appear here.
          </EmptyState>
        </div>
      );
    }
    return (
      <div className="create create--wide">
        <PageHeader title="Review your Nexoran" subtitle={draft.source === 'describe' ? 'Drafted from your description. Change anything you like, then save.' : 'Drafted from your answers. Change anything you like, then save.'} />
        <ReviewForm mode="create" initial={draft.config} source={draft.source} />
      </div>
    );
  }

  if (existing.loading && !existing.data) {
    return (
      <div className="create create--narrow">
        <PageHeader title="Edit Nexoran" />
        <LoadingState label="Loading…" rows={3} />
      </div>
    );
  }
  if (existing.error || !existing.data) {
    const missing = isBackendError(existing.error) && existing.error.code === 'not_found';
    return (
      <div className="create create--narrow">
        <PageHeader title="Edit Nexoran" />
        <ErrorState
          title={missing ? 'We couldn’t find that Nexoran' : 'We couldn’t open it'}
          message={missing ? 'It may have been deleted, or it may belong to someone else.' : errorMessage(existing.error)}
          onRetry={missing ? undefined : existing.reload}
          action={
            <LinkButton to="/app/nexorans" variant="secondary">
              Go to My Nexorans
            </LinkButton>
          }
        />
      </div>
    );
  }
  const a = existing.data;
  return (
    <div className="create create--wide">
      <PageHeader title={`Edit ${a.name}`} subtitle="Change anything, then save. Your conversations stay as they are." documentTitle={`Edit ${a.name}`} />
      <ReviewForm key={a.id} mode="edit" initial={coerceConfig(a)} existing={a} />
    </div>
  );
}
