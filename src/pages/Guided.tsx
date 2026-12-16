/**
 * Guided creation: six short steps, each with its own validation. Answers and the
 * current step are kept in sessionStorage so going back, refreshing or leaving
 * and returning never loses progress.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { navigate } from '../app/router.ts';
import { GUIDED_STEPS, draftFromGuided, emptyGuidedAnswers, guidedStepErrors, suggestNames } from '../lib/drafter.ts';
import type { GuidedAnswers, GuidedStep } from '../lib/drafter.ts';
import { clearDrafts, readGuidedDraft, writeGuidedDraft, writeReviewDraft } from '../lib/drafts.ts';
import { safeStorage } from '../lib/storage.ts';
import { LIMITS } from '../lib/types.ts';
import type { FieldErrors } from '../lib/validation.ts';
import { Button, LinkButton, PageHeader, TextArea, TextInput } from '../components/ui.tsx';
import { CapabilityPicker, ReplyFormatPicker, ReplyLengthPicker, TagsInput, TonePicker } from '../components/fields.tsx';
import { ConfirmDialog } from '../components/nexoran.tsx';
import { IconArrowLeft, IconArrowRight } from '../components/icons.tsx';
import { focusFirstInvalid } from '../components/form.ts';

const STEP_TITLES: Record<GuidedStep, { short: string; question: string }> = {
  1: { short: 'Purpose', question: 'What should your Nexoran help with?' },
  2: { short: 'Audience', question: 'Who will use it?' },
  3: { short: 'Knowledge', question: 'What should it know?' },
  4: { short: 'Voice', question: 'How should it communicate?' },
  5: { short: 'Rules', question: 'What should it do, and what should it avoid?' },
  6: { short: 'Name', question: 'What should it be called?' },
};

const HELP_EXAMPLES = ['Help me revise GCSE algebra step by step', 'Turn my rough meeting notes into clear summaries', 'Plan simple weeknight dinners from what I have'];
const AUDIENCE_EXAMPLES = ['Secondary school students', 'Busy professionals', 'Complete beginners', 'Small business owners'];

function Chips(props: { label: string; items: readonly string[]; onPick: (v: string) => void }) {
  return (
    <div className="example-chips" role="group" aria-label={props.label}>
      <span className="example-chips__label muted">Try:</span>
      {props.items.map((t) => (
        <Button key={t} type="button" variant="secondary" size="sm" onClick={() => props.onPick(t)}>
          {t}
        </Button>
      ))}
    </div>
  );
}

export function Guided() {
  const storage = safeStorage('session');
  const initial = useMemo(() => readGuidedDraft(storage), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [step, setStep] = useState<GuidedStep>(initial?.step ?? 1);
  const [answers, setAnswers] = useState<GuidedAnswers>(initial?.answers ?? emptyGuidedAnswers());
  const [errors, setErrors] = useState<FieldErrors>({});
  const [confirmReset, setConfirmReset] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  useEffect(() => {
    writeGuidedDraft(storage, { step, answers });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, answers]);

  // After Next or Back, move focus to the new question so keyboard and screen-reader users know where they are.
  useEffect(() => {
    if (!moved.current) {
      moved.current = true;
      return;
    }
    headingRef.current?.focus();
  }, [step]);

  const set = <K extends keyof GuidedAnswers>(key: K, value: GuidedAnswers[K]) => {
    setAnswers((a) => ({ ...a, [key]: value }));
    if (errors[key as string]) setErrors((e) => ({ ...e, [key]: '' }));
  };

  function next() {
    const found = guidedStepErrors(step, answers);
    setErrors(found);
    if (Object.keys(found).length) {
      focusFirstInvalid(formRef.current);
      return;
    }
    if (step < 6) {
      setStep((step + 1) as GuidedStep);
      return;
    }
    // Last step: check everything once more (a draft could have been edited elsewhere), then hand over.
    for (const s of GUIDED_STEPS) {
      const e = guidedStepErrors(s, answers);
      if (Object.keys(e).length) {
        setStep(s);
        setErrors(e);
        return;
      }
    }
    writeReviewDraft(storage, { source: 'guided', config: draftFromGuided(answers) });
    navigate('/app/create/review');
  }

  const names = useMemo(() => suggestNames(answers), [answers.helpWith, answers.audience]); // eslint-disable-line react-hooks/exhaustive-deps
  const info = STEP_TITLES[step];

  return (
    <div className="create create--narrow guided">
      <PageHeader title="Create with questions" subtitle="Six short steps. Your answers are saved as you go, and you can go back at any time." documentTitle={`Step ${step} of 6: ${info.short}`} />

      <div className="guided-progress">
        <p className="guided-progress__text">
          Step {step} of 6 <span className="muted">· {info.short}</span>
        </p>
        <div className="guided-progress__bar" role="progressbar" aria-label="Progress through the questions" aria-valuemin={1} aria-valuemax={6} aria-valuenow={step} aria-valuetext={`Step ${step} of 6: ${info.short}`}>
          <span style={{ width: `${(step / 6) * 100}%` }} />
        </div>
      </div>

      <form
        ref={formRef}
        className="stack guided-step"
        onSubmit={(e) => {
          e.preventDefault();
          next();
        }}
        noValidate
      >
        <h2 ref={headingRef} tabIndex={-1} className="guided-step__title">
          {info.question}
        </h2>

        {step === 1 ? (
          <>
            <TextArea
              label="What it helps with"
              hint="A sentence or two is plenty."
              value={answers.helpWith}
              onChange={(v) => set('helpWith', v)}
              error={errors.helpWith}
              rows={4}
              required
              autoFocus
            />
            <Chips label="Examples for what it helps with" items={HELP_EXAMPLES} onPick={(t) => set('helpWith', t)} />
          </>
        ) : null}

        {step === 2 ? (
          <>
            <TextInput label="Who it is for" hint="Optional. It helps the Nexoran pitch its answers at the right level." value={answers.audience} onChange={(v) => set('audience', v)} error={errors.audience} optional autoFocus />
            <Chips label="Examples for who it is for" items={AUDIENCE_EXAMPLES} onPick={(t) => set('audience', t)} />
          </>
        ) : null}

        {step === 3 ? (
          <>
            <TextArea
              label="Anything it should know"
              hint="Optional. Facts, terms or background it should rely on."
              value={answers.knowledge}
              onChange={(v) => set('knowledge', v)}
              error={errors.knowledge}
              rows={5}
              optional
              autoFocus
            />
            <TagsInput label="Topics it is strong in" value={answers.expertise} onChange={(t) => set('expertise', t)} error={errors.expertise} placeholder="Algebra, fractions, exam technique" />
          </>
        ) : null}

        {step === 4 ? (
          <>
            <TonePicker values={answers.tones} onChange={(v) => set('tones', v)} error={errors.tones} />
            <ReplyLengthPicker value={answers.replyLength} onChange={(v) => set('replyLength', v)} />
            <ReplyFormatPicker value={answers.replyFormat} onChange={(v) => set('replyFormat', v)} />
            <TextArea label="Anything else about its style" hint="Optional. For example: use British spelling, never use emoji." value={answers.styleNotes} onChange={(v) => set('styleNotes', v)} error={errors.styleNotes} rows={3} optional />
          </>
        ) : null}

        {step === 5 ? (
          <>
            <TextArea label="What it should always do" hint="Optional. One or two habits that matter." value={answers.dos} onChange={(v) => set('dos', v)} error={errors.dos} rows={3} optional autoFocus />
            <TextArea label="What it should never do" hint="Optional. Limits and things to steer away from." value={answers.donts} onChange={(v) => set('donts', v)} error={errors.donts} rows={3} optional />
            <CapabilityPicker values={answers.capabilities} onChange={(v) => set('capabilities', v)} />
          </>
        ) : null}

        {step === 6 ? (
          <>
            <TextInput label="Name" hint={`${LIMITS.nameMin}–${LIMITS.nameMax} characters. You can rename it later.`} value={answers.name} onChange={(v) => set('name', v)} error={errors.name} required autoFocus />
            {names.length ? <Chips label="Name ideas" items={names} onPick={(t) => set('name', t)} /> : null}
          </>
        ) : null}

        <div className="create-actions">
          {step === 1 ? (
            <LinkButton to="/app/create" variant="ghost" icon={<IconArrowLeft size={18} />}>
              Back
            </LinkButton>
          ) : (
            <Button
              type="button"
              variant="ghost"
              icon={<IconArrowLeft size={18} />}
              onClick={() => {
                setErrors({});
                setStep((step - 1) as GuidedStep);
              }}
            >
              Back
            </Button>
          )}
          <Button type="submit" variant="primary">
            {step < 6 ? 'Next' : 'Review your Nexoran'}
            {step < 6 ? <IconArrowRight size={18} /> : null}
          </Button>
        </div>
        <div>
          <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmReset(true)}>
            Start over
          </Button>
        </div>
      </form>

      <ConfirmDialog
        open={confirmReset}
        tone="danger"
        title="Start over?"
        description="Your answers so far will be cleared."
        confirmLabel="Clear my answers"
        onClose={() => setConfirmReset(false)}
        onConfirm={async () => {
          clearDrafts(storage, ['guided']);
          setAnswers(emptyGuidedAnswers());
          setErrors({});
          setStep(1);
          setConfirmReset(false);
        }}
      />
    </div>
  );
}
