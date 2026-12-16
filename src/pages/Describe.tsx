/**
 * Free-text creation: the person describes the Nexoran in ordinary language and
 * gets a structured draft on the shared review screen.
 */
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { navigate } from '../app/router.ts';
import { DESCRIBE_EXAMPLES, DESCRIBE_MAX, DESCRIBE_MIN, DRAFTER_NOTE, describeError, draftFromDescription } from '../lib/drafter.ts';
import { readDescribeDraft, writeDescribeDraft, writeReviewDraft } from '../lib/drafts.ts';
import { safeStorage } from '../lib/storage.ts';
import { Button, LinkButton, Notice, PageHeader, TextArea } from '../components/ui.tsx';
import { IconArrowLeft } from '../components/icons.tsx';
import { focusFirstInvalid } from '../components/form.ts';

export function Describe() {
  const storage = safeStorage('session');
  const [text, setText] = useState(() => readDescribeDraft(storage));
  const [error, setError] = useState<string | undefined>();
  const formRef = useRef<HTMLFormElement>(null);
  const first = useRef(true);

  // Keep the text so a refresh, or coming back from the review screen, does not lose it.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    writeDescribeDraft(storage, text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const err = describeError(text);
    setError(err ?? undefined);
    if (err) {
      focusFirstInvalid(formRef.current);
      return;
    }
    writeDescribeDraft(storage, text);
    writeReviewDraft(storage, { source: 'describe', config: draftFromDescription(text) });
    navigate('/app/create/review');
  }

  const count = text.trim().length;

  return (
    <div className="create create--narrow">
      <PageHeader title="Describe your Nexoran" subtitle="Say who it helps, what it does and how it should sound. You can change everything on the next screen." />
      <form ref={formRef} className="stack" onSubmit={submit} noValidate>
        <TextArea
          label="Describe the Nexoran you want"
          value={text}
          onChange={(v) => {
            setText(v);
            if (error) setError(undefined);
          }}
          rows={8}
          error={error}
          hint={`${count.toLocaleString('en-GB')} of ${DESCRIBE_MAX.toLocaleString('en-GB')} characters. At least ${DESCRIBE_MIN}.`}
          autoFocus
          required
        />
        <div className="example-chips" role="group" aria-label="Examples to start from">
          <span className="example-chips__label muted">Try an example:</span>
          {DESCRIBE_EXAMPLES.map((ex) => (
            <Button
              key={ex.label}
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setText(ex.text);
                setError(undefined);
              }}
            >
              {ex.label}
            </Button>
          ))}
        </div>
        <Notice tone="info">{DRAFTER_NOTE}</Notice>
        <div className="create-actions">
          <LinkButton to="/app/create" variant="ghost" icon={<IconArrowLeft size={18} />}>
            Back
          </LinkButton>
          <Button type="submit" variant="primary">
            Draft my Nexoran
          </Button>
        </div>
      </form>
    </div>
  );
}
