/**
 * Sign in and sign up. Both talk to the Backend only; when a session starts,
 * App.tsx notices and moves the person on to `?next=` or the dashboard.
 */
import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useApp } from '../app/context.tsx';
import { useRoute, withNext } from '../app/router.ts';
import { errorMessage, isBackendError } from '../lib/backend.ts';
import { emailError, passwordError, validateDisplayName } from '../lib/validation.ts';
import type { FieldErrors } from '../lib/validation.ts';
import { LIMITS } from '../lib/types.ts';
import { Button, Checkbox, Link, Notice, PageHeader, TextInput } from '../components/ui.tsx';
import { focusFirstInvalid } from '../components/form.ts';

function DemoNote() {
  const { backend } = useApp();
  if (backend.mode !== 'demo') return null;
  return (
    <Notice tone="info" title="This is a demo">
      Accounts and everything you make are kept in this browser only. Nothing is sent anywhere, and clearing your browser data removes it.
    </Notice>
  );
}

function PasswordField(props: {
  label?: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  hint?: string;
  autoComplete: 'current-password' | 'new-password';
  show: boolean;
  onToggleShow: (show: boolean) => void;
}) {
  return (
    <div className="auth-password">
      <TextInput
        label={props.label ?? 'Password'}
        type={props.show ? 'text' : 'password'}
        name="password"
        autoComplete={props.autoComplete}
        value={props.value}
        onChange={props.onChange}
        error={props.error}
        hint={props.hint}
        required
        spellCheck={false}
      />
      <Checkbox label="Show it as I type" checked={props.show} onChange={props.onToggleShow} />
    </div>
  );
}

export function SignIn() {
  const { backend } = useApp();
  const route = useRoute();
  const next = route.query.next;
  const formRef = useRef<HTMLFormElement>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const found: FieldErrors = {};
    const ee = emailError(email);
    if (ee) found.email = ee;
    if (!password) found.password = 'Enter your password.';
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length) {
      focusFirstInvalid(formRef.current);
      return;
    }
    setBusy(true);
    try {
      await backend.signIn({ email, password });
      // The session change takes this screen away; nothing more to do here.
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

  return (
    <div className="container auth-page">
      <div className="auth-card">
        <PageHeader title="Sign in" eyebrow="Welcome back" subtitle="Pick up where you left off." documentTitle="Sign in" />
        <form ref={formRef} className="stack" onSubmit={(e) => void submit(e)} noValidate>
          {formError ? <Notice tone="error" title="We couldn’t sign you in">{formError}</Notice> : null}
          <TextInput
            label="Email"
            type="email"
            name="email"
            autoComplete="email"
            inputMode="email"
            value={email}
            onChange={setEmail}
            error={errors.email}
            required
            autoFocus
            spellCheck={false}
          />
          <PasswordField value={password} onChange={setPassword} error={errors.password} autoComplete="current-password" show={show} onToggleShow={setShow} />
          <Button type="submit" variant="primary" loading={busy}>
            Sign in
          </Button>
        </form>
        <p className="auth-switch muted">
          New to Nexora? <Link to={next ? withNext('/signup', next) : '/signup'}>Create an account</Link>
        </p>
        {__NEXORA_DEMO__ ? <DemoNote /> : null}
      </div>
    </div>
  );
}

export function SignUp() {
  const { backend } = useApp();
  const route = useRoute();
  const next = route.query.next;
  const formRef = useRef<HTMLFormElement>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [confirmNote, setConfirmNote] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const validate = (): FieldErrors => {
    const found: FieldErrors = {};
    const n = validateDisplayName(name);
    if (!n.ok) Object.assign(found, n.errors);
    const ee = emailError(email);
    if (ee) found.email = ee;
    const pe = passwordError(password);
    if (pe) found.password = pe;
    return found;
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const found = validate();
    setErrors(found);
    setFormError(null);
    setConfirmNote(null);
    if (Object.keys(found).length) {
      focusFirstInvalid(formRef.current);
      return;
    }
    setBusy(true);
    try {
      await backend.signUp({ email, password, displayName: name });
    } catch (err) {
      if (isBackendError(err) && err.code === 'confirm_email') {
        setConfirmNote(err.message);
      } else if (isBackendError(err) && (err.code === 'invalid' || err.code === 'conflict') && err.fields) {
        setErrors(err.fields);
        focusFirstInvalid(formRef.current);
      } else {
        setFormError(errorMessage(err));
      }
      setBusy(false);
    }
  }

  return (
    <div className="container auth-page">
      <div className="auth-card">
        <PageHeader
          title="Create your account"
          eyebrow="Get started"
          subtitle="Set up your workspace, then create your first Nexoran."
          documentTitle="Create your account"
        />
        <form ref={formRef} className="stack" onSubmit={(e) => void submit(e)} noValidate>
          {confirmNote ? <Notice tone="info" title="Check your email">{confirmNote}</Notice> : null}
          {formError ? <Notice tone="error" title="We couldn’t create your account">{formError}</Notice> : null}
          <TextInput
            label="Your name"
            name="name"
            autoComplete="name"
            value={name}
            onChange={setName}
            error={errors.displayName}
            hint={`Shown in the app. ${LIMITS.displayNameMin}–${LIMITS.displayNameMax} characters.`}
            maxLength={LIMITS.displayNameMax + 20}
            required
            autoFocus
          />
          <TextInput
            label="Email"
            type="email"
            name="email"
            autoComplete="email"
            inputMode="email"
            value={email}
            onChange={setEmail}
            error={errors.email}
            required
            spellCheck={false}
          />
          <PasswordField
            value={password}
            onChange={setPassword}
            error={errors.password}
            hint={`At least ${LIMITS.passwordMin} characters. A few words in a row works well.`}
            autoComplete="new-password"
            show={show}
            onToggleShow={setShow}
          />
          <Button type="submit" variant="primary" loading={busy}>
            Create account
          </Button>
          <p className="auth-fine muted">
            By creating an account you agree to the <Link to="/terms">Terms</Link> and the <Link to="/privacy">Privacy notice</Link>. Both are drafts for now.
          </p>
        </form>
        <p className="auth-switch muted">
          Already have an account? <Link to={next ? withNext('/signin', next) : '/signin'}>Sign in</Link>
        </p>
        {__NEXORA_DEMO__ ? <DemoNote /> : null}
      </div>
    </div>
  );
}
