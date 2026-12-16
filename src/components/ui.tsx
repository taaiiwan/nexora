/**
 * The Nexora UI kit. Every screen builds on these so spacing, focus, states and
 * accessibility wiring stay consistent. Classes live in src/styles/components.css.
 */
import { createElement, useEffect, useId, useRef } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { hrefFor } from '../app/route-table.ts';
import { useDocumentTitle } from '../app/hooks.ts';
import { IconAlert, IconCheck, IconChevronDown, IconInfo, IconX } from './icons.tsx';
import { initials } from '../lib/format.ts';

const cx = (...parts: Array<string | false | null | undefined>): string => parts.filter(Boolean).join(' ');

// ---------------------------------------------------------------------------
// Links and buttons
// ---------------------------------------------------------------------------

/** An in-app link. `to` is a route path such as "/app/create". */
export function Link(props: { to: string; className?: string; children: ReactNode; 'aria-label'?: string; 'aria-current'?: 'page' | undefined; onClick?: () => void; title?: string }) {
  return (
    <a
      href={hrefFor(props.to)}
      className={props.className}
      aria-label={props['aria-label']}
      aria-current={props['aria-current']}
      title={props.title}
      onClick={props.onClick}
    >
      {props.children}
    </a>
  );
}

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'md' | 'sm';

const btnClass = (variant: ButtonVariant, size: ButtonSize, extra?: string) => cx('btn', `btn--${variant}`, size === 'sm' && 'btn--sm', extra);

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'type'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Shows a spinner, disables the button and sets aria-busy. */
  loading?: boolean;
  /** Leading icon. */
  icon?: ReactNode;
  type?: 'button' | 'submit' | 'reset';
  className?: string;
}

export function Button({ variant = 'secondary', size = 'md', loading, icon, children, className, type = 'button', disabled, ...rest }: ButtonProps) {
  return (
    <button {...rest} type={type} className={btnClass(variant, size, className)} disabled={disabled || loading} aria-busy={loading ? true : undefined}>
      {loading ? <Spinner size={16} /> : icon}
      {children}
    </button>
  );
}

/** A link that looks like a button. */
export function LinkButton(props: { to: string; variant?: ButtonVariant; size?: ButtonSize; icon?: ReactNode; className?: string; children: ReactNode; 'aria-label'?: string }) {
  return (
    <a href={hrefFor(props.to)} className={btnClass(props.variant ?? 'secondary', props.size ?? 'md', props.className)} aria-label={props['aria-label']}>
      {props.icon}
      {props.children}
    </a>
  );
}

// ---------------------------------------------------------------------------
// Form fields
// ---------------------------------------------------------------------------

export interface FieldBase {
  label: string;
  hint?: string;
  error?: string;
  /** Marks the field required (asterisk-free: the word "required" is not shown, the control is aria-required). */
  required?: boolean;
  /** Shows a quiet "optional" tag next to the label. */
  optional?: boolean;
  /** Keeps the label for screen readers only. */
  labelHidden?: boolean;
  className?: string;
}

export interface FieldA11y {
  id: string;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
  'aria-required'?: true;
}

/** Label, hint and error wired to one control through ids and aria attributes. */
export function Field(props: FieldBase & { children: (a11y: FieldA11y) => ReactNode }) {
  const id = useId();
  const hintId = props.hint ? `${id}-hint` : undefined;
  const errId = props.error ? `${id}-error` : undefined;
  const describedBy = [hintId, errId].filter(Boolean).join(' ') || undefined;
  return (
    <div className={cx('field', props.error && 'field--invalid', props.className)}>
      <label htmlFor={id} className={cx('field__label', props.labelHidden && 'sr-only')}>
        {props.label}
        {props.optional ? <span className="field__opt"> (optional)</span> : null}
      </label>
      {props.hint ? (
        <p id={hintId} className="field__hint">
          {props.hint}
        </p>
      ) : null}
      {props.children({
        id,
        'aria-describedby': describedBy,
        'aria-invalid': props.error ? true : undefined,
        'aria-required': props.required ? true : undefined,
      })}
      {props.error ? (
        <p id={errId} className="field__error" role="alert">
          {props.error}
        </p>
      ) : null}
    </div>
  );
}

export interface TextInputProps extends FieldBase {
  value: string;
  onChange: (value: string) => void;
  type?: 'text' | 'email' | 'password' | 'search' | 'url';
  name?: string;
  autoComplete?: string;
  placeholder?: string;
  maxLength?: number;
  disabled?: boolean;
  autoFocus?: boolean;
  spellCheck?: boolean;
  inputMode?: 'text' | 'email' | 'search' | 'url';
}

export function TextInput({ label, hint, error, required, optional, labelHidden, className, value, onChange, type = 'text', ...rest }: TextInputProps) {
  return (
    <Field label={label} hint={hint} error={error} required={required} optional={optional} labelHidden={labelHidden} className={className}>
      {(a) => <input {...a} {...rest} className="input" type={type} value={value} onChange={(e) => onChange(e.target.value)} required={required} />}
    </Field>
  );
}

export interface TextAreaProps extends FieldBase {
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  name?: string;
  placeholder?: string;
  maxLength?: number;
  /** Shows "123 / 400" under the field. Needs maxLength. */
  showCount?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
}

export function TextArea({ label, hint, error, required, optional, labelHidden, className, value, onChange, rows = 4, showCount, maxLength, ...rest }: TextAreaProps) {
  return (
    <Field label={label} hint={hint} error={error} required={required} optional={optional} labelHidden={labelHidden} className={className}>
      {(a) => (
        <>
          <textarea {...a} {...rest} className="input input--area" rows={rows} maxLength={maxLength} value={value} onChange={(e) => onChange(e.target.value)} required={required} />
          {showCount && maxLength ? (
            <p className="field__count" aria-hidden="true">
              {value.length} / {maxLength}
            </p>
          ) : null}
        </>
      )}
    </Field>
  );
}

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
}

export interface SelectProps<T extends string = string> extends FieldBase {
  value: T | '';
  onChange: (value: T) => void;
  options: readonly SelectOption<T>[];
  /** Adds a first, empty option with this text. */
  placeholder?: string;
  name?: string;
  disabled?: boolean;
}

export function Select<T extends string = string>({ label, hint, error, required, optional, labelHidden, className, value, onChange, options, placeholder, ...rest }: SelectProps<T>) {
  return (
    <Field label={label} hint={hint} error={error} required={required} optional={optional} labelHidden={labelHidden} className={className}>
      {(a) => (
        <div className="select-wrap">
          <select {...a} {...rest} className="input input--select" value={value} onChange={(e) => onChange(e.target.value as T)} required={required}>
            {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <IconChevronDown size={18} />
        </div>
      )}
    </Field>
  );
}

export function Checkbox(props: { label: ReactNode; checked: boolean; onChange: (checked: boolean) => void; hint?: string; error?: string; disabled?: boolean; name?: string; className?: string }) {
  const id = useId();
  const hintId = props.hint ? `${id}-hint` : undefined;
  const errId = props.error ? `${id}-error` : undefined;
  return (
    <div className={cx('check', props.error && 'field--invalid', props.className)}>
      <input
        id={id}
        name={props.name}
        type="checkbox"
        checked={props.checked}
        disabled={props.disabled}
        onChange={(e) => props.onChange(e.target.checked)}
        aria-describedby={[hintId, errId].filter(Boolean).join(' ') || undefined}
        aria-invalid={props.error ? true : undefined}
      />
      <div className="check__text">
        <label htmlFor={id}>{props.label}</label>
        {props.hint ? (
          <p id={hintId} className="field__hint">
            {props.hint}
          </p>
        ) : null}
        {props.error ? (
          <p id={errId} className="field__error" role="alert">
            {props.error}
          </p>
        ) : null}
      </div>
    </div>
  );
}

export interface ChipOption<T extends string = string> {
  value: T;
  label: string;
  /** Small second line, e.g. an example. */
  hint?: string;
}

interface ChipsBase {
  legend: string;
  hint?: string;
  error?: string;
  disabled?: boolean;
  className?: string;
  /** Visually hide the legend (it stays for screen readers). */
  legendHidden?: boolean;
}

function Chips<T extends string>(props: ChipsBase & { options: readonly ChipOption<T>[]; selected: readonly T[]; kind: 'checkbox' | 'radio'; max?: number; onToggle: (value: T) => void }) {
  const id = useId();
  const hintId = props.hint ? `${id}-hint` : undefined;
  const errId = props.error ? `${id}-error` : undefined;
  const full = props.kind === 'checkbox' && props.max !== undefined && props.selected.length >= props.max;
  return (
    <fieldset className={cx('chips', props.error && 'field--invalid', props.className)} aria-describedby={[hintId, errId].filter(Boolean).join(' ') || undefined} disabled={props.disabled}>
      <legend className={cx('field__label', props.legendHidden && 'sr-only')}>{props.legend}</legend>
      {props.hint ? (
        <p id={hintId} className="field__hint">
          {props.hint}
        </p>
      ) : null}
      <div className="chips__list">
        {props.options.map((o) => {
          const on = props.selected.includes(o.value);
          return (
            <label key={o.value} className={cx('chip', on && 'chip--on')}>
              <input type={props.kind} name={id} checked={on} disabled={full && !on} onChange={() => props.onToggle(o.value)} />
              <span className="chip__body">
                <span className="chip__label">{o.label}</span>
                {o.hint ? <span className="chip__hint">{o.hint}</span> : null}
              </span>
            </label>
          );
        })}
      </div>
      {props.error ? (
        <p id={errId} className="field__error" role="alert">
          {props.error}
        </p>
      ) : null}
    </fieldset>
  );
}

/** Pick several (optionally at most `max`). */
export function ChoiceChips<T extends string>(props: ChipsBase & { options: readonly ChipOption<T>[]; values: readonly T[]; onChange: (values: T[]) => void; max?: number }) {
  return (
    <Chips
      {...props}
      kind="checkbox"
      selected={props.values}
      onToggle={(v) => props.onChange(props.values.includes(v) ? props.values.filter((x) => x !== v) : [...props.values, v])}
    />
  );
}

/** Pick exactly one. */
export function RadioChips<T extends string>(props: ChipsBase & { options: readonly ChipOption<T>[]; value: T | ''; onChange: (value: T) => void }) {
  return <Chips {...props} kind="radio" selected={props.value ? [props.value] : []} onToggle={(v) => props.onChange(v)} />;
}

// ---------------------------------------------------------------------------
// Dialog (native <dialog>: focus trap, Escape and inert background for free)
// ---------------------------------------------------------------------------

export function Dialog(props: { open: boolean; onClose: () => void; title: string; description?: string; children: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg' }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();
  const onClose = useRef(props.onClose);
  onClose.current = props.onClose;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (props.open && !d.open) d.showModal();
    if (!props.open && d.open) d.close();
  }, [props.open]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const onCancel = (e: Event) => {
      e.preventDefault();
      onClose.current();
    };
    d.addEventListener('cancel', onCancel);
    return () => d.removeEventListener('cancel', onCancel);
  }, []);

  return (
    <dialog
      ref={ref}
      className={cx('dialog', `dialog--${props.size ?? 'md'}`)}
      aria-labelledby={titleId}
      aria-describedby={props.description ? descId : undefined}
      onClick={(e) => {
        if (e.target === ref.current) props.onClose();
      }}
    >
      {props.open ? (
        <div className="dialog__panel">
          <div className="dialog__head">
            <h2 id={titleId} className="dialog__title">
              {props.title}
            </h2>
            {props.description ? (
              <p id={descId} className="muted">
                {props.description}
              </p>
            ) : null}
          </div>
          <div className="dialog__body">{props.children}</div>
          {props.footer ? <div className="dialog__footer">{props.footer}</div> : null}
          <button type="button" className="dialog__close" onClick={props.onClose} aria-label="Close">
            <IconX size={18} />
          </button>
        </div>
      ) : null}
    </dialog>
  );
}

// ---------------------------------------------------------------------------
// Surfaces and small elements
// ---------------------------------------------------------------------------

export function Card(props: { children: ReactNode; className?: string; raised?: boolean; as?: 'div' | 'section' | 'article' | 'li' | 'aside'; padding?: 'none' | 'md' | 'lg'; interactive?: boolean }) {
  return createElement(
    props.as ?? 'div',
    { className: cx('card', props.raised && 'card--raised', props.padding === 'none' && 'card--flush', props.padding === 'lg' && 'card--roomy', props.interactive && 'card--interactive', props.className) },
    props.children,
  );
}

export function Badge(props: { children: ReactNode; tone?: 'neutral' | 'accent' | 'blue' | 'success' | 'warn' | 'danger'; className?: string; title?: string }) {
  return (
    <span className={cx('badge', `badge--${props.tone ?? 'neutral'}`, props.className)} title={props.title}>
      {props.children}
    </span>
  );
}

export function Avatar(props: { name: string; size?: number; className?: string }) {
  const size = props.size ?? 36;
  return (
    <span className={cx('avatar', props.className)} style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }} aria-hidden="true">
      {initials(props.name)}
    </span>
  );
}

export type NoticeTone = 'info' | 'warn' | 'success' | 'error';

export function Notice(props: { tone?: NoticeTone; title?: string; children?: ReactNode; action?: ReactNode; className?: string }) {
  const tone = props.tone ?? 'info';
  const Icon = tone === 'success' ? IconCheck : tone === 'info' ? IconInfo : IconAlert;
  return (
    <div className={cx('notice', `notice--${tone}`, props.className)} role={tone === 'error' ? 'alert' : undefined}>
      <Icon size={18} className="notice__icon" />
      <div className="notice__body">
        {props.title ? <p className="notice__title">{props.title}</p> : null}
        {props.children ? <div className="notice__text">{props.children}</div> : null}
      </div>
      {props.action ? <div className="notice__action">{props.action}</div> : null}
    </div>
  );
}

/**
 * The page's one <h1>. It receives focus when the route changes (see App.tsx),
 * and sets the browser tab title.
 */
export function PageHeader(props: { title: string; subtitle?: ReactNode; eyebrow?: string; actions?: ReactNode; documentTitle?: string; className?: string }) {
  useDocumentTitle(props.documentTitle ?? props.title);
  return (
    <header className={cx('page-header', props.className)}>
      <div className="page-header__text">
        {props.eyebrow ? <p className="eyebrow">{props.eyebrow}</p> : null}
        <h1 tabIndex={-1} data-page-title="">
          {props.title}
        </h1>
        {props.subtitle ? <div className="page-header__sub muted">{props.subtitle}</div> : null}
      </div>
      {props.actions ? <div className="page-header__actions">{props.actions}</div> : null}
    </header>
  );
}

export function Spinner(props: { size?: number; label?: string }) {
  const size = props.size ?? 20;
  return (
    <svg className="spinner" width={size} height={size} viewBox="0 0 24 24" fill="none" role={props.label ? 'img' : undefined} aria-label={props.label} aria-hidden={props.label ? undefined : true} focusable="false">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.4" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

/** A placeholder block for list loading states. Decorative. */
export function Skeleton(props: { height?: number | string; width?: number | string; className?: string }) {
  return <div className={cx('skeleton', props.className)} style={{ height: props.height, width: props.width }} aria-hidden="true" />;
}

// ---------------------------------------------------------------------------
// Whole-area states. With `page`, the title is the page's <h1> (so a screen that
// is only a loading, empty or error state still has a heading and focus target).
// ---------------------------------------------------------------------------

function StateTitle(props: { page?: boolean; children: ReactNode }) {
  return props.page ? (
    <h1 className="state__title" tabIndex={-1} data-page-title="">
      {props.children}
    </h1>
  ) : (
    <h2 className="state__title">{props.children}</h2>
  );
}

export function LoadingState(props: { label?: string; page?: boolean; rows?: number }) {
  const label = props.label ?? 'Loading…';
  return (
    <div className="state state--loading" role="status" aria-live="polite">
      {props.page ? <h1 className="sr-only" tabIndex={-1} data-page-title="">{label}</h1> : null}
      <Spinner size={22} />
      <span className="state__label">{label}</span>
      {props.rows ? (
        <div className="state__rows" aria-hidden="true">
          {Array.from({ length: props.rows }, (_, i) => (
            <Skeleton key={i} height={64} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function EmptyState(props: { title: string; children?: ReactNode; action?: ReactNode; icon?: ReactNode; page?: boolean; className?: string }) {
  return (
    <div className={cx('state state--empty', props.className)}>
      {props.icon ? <div className="state__icon">{props.icon}</div> : null}
      <StateTitle page={props.page}>{props.title}</StateTitle>
      {props.children ? <div className="state__text muted">{props.children}</div> : null}
      {props.action ? <div className="state__action">{props.action}</div> : null}
    </div>
  );
}

export function ErrorState(props: { title?: string; message: string; onRetry?: () => void; retryLabel?: string; page?: boolean; action?: ReactNode }) {
  return (
    <div className="state state--error" role="alert">
      <div className="state__icon">
        <IconAlert size={26} />
      </div>
      <StateTitle page={props.page}>{props.title ?? 'We couldn’t load that'}</StateTitle>
      <p className="state__text muted">{props.message}</p>
      <div className="state__action">
        {props.onRetry ? (
          <Button variant="secondary" onClick={props.onRetry}>
            {props.retryLabel ?? 'Try again'}
          </Button>
        ) : null}
        {props.action}
      </div>
    </div>
  );
}
