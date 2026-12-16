/**
 * Form pieces shared by the guided flow and the review/edit screen.
 */
import { useEffect, useState } from 'react';
import { CAPABILITIES, CAPABILITY_LABELS, LIMITS, REPLY_FORMATS, REPLY_LENGTHS, TONES } from '../lib/types.ts';
import type { Capability, ReplyFormat, ReplyLength, Tone } from '../lib/types.ts';
import { cleanTags } from '../lib/validation.ts';
import { REPLY_FORMAT_LABELS, REPLY_LENGTH_LABELS, TONE_LABELS } from '../lib/labels.ts';
import { Badge, ChoiceChips, RadioChips, TextInput } from './ui.tsx';

/**
 * Short topics typed as a comma-separated line. The text stays as typed (so a
 * trailing comma is not eaten) while the parsed tags are reported upward and
 * shown underneath.
 */
export function TagsInput(props: { label: string; value: string[]; onChange: (tags: string[]) => void; hint?: string; error?: string; placeholder?: string }) {
  const [text, setText] = useState(props.value.join(', '));
  // Follow outside changes (for example "start over") without fighting the person's typing.
  useEffect(() => {
    if (cleanTags(text).join('|') !== props.value.join('|')) setText(props.value.join(', '));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.value.join('|')]);
  return (
    <div className="tags-field">
      <TextInput
        label={props.label}
        value={text}
        onChange={(t) => {
          setText(t);
          props.onChange(cleanTags(t));
        }}
        hint={props.hint ?? `Separate topics with commas. Up to ${LIMITS.expertiseMax}, ${LIMITS.expertiseLen} characters each.`}
        error={props.error}
        placeholder={props.placeholder}
        optional
      />
      {props.value.length ? (
        <ul className="tags-field__list" aria-label="Topics so far">
          {props.value.map((t) => (
            <li key={t}>
              <Badge tone="accent">{t}</Badge>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function TonePicker(props: { values: Tone[]; onChange: (v: Tone[]) => void; error?: string }) {
  return (
    <ChoiceChips<Tone>
      legend="Tone"
      hint="Choose one to three."
      options={TONES.map((t) => ({ value: t, label: TONE_LABELS[t].label, hint: TONE_LABELS[t].hint }))}
      values={props.values}
      onChange={props.onChange}
      max={3}
      error={props.error}
    />
  );
}

export function ReplyLengthPicker(props: { value: ReplyLength; onChange: (v: ReplyLength) => void; error?: string }) {
  return (
    <RadioChips<ReplyLength>
      legend="Reply length"
      options={REPLY_LENGTHS.map((v) => ({ value: v, label: REPLY_LENGTH_LABELS[v].label, hint: REPLY_LENGTH_LABELS[v].hint }))}
      value={props.value}
      onChange={props.onChange}
      error={props.error}
    />
  );
}

export function ReplyFormatPicker(props: { value: ReplyFormat; onChange: (v: ReplyFormat) => void; error?: string }) {
  return (
    <RadioChips<ReplyFormat>
      legend="Reply format"
      options={REPLY_FORMATS.map((v) => ({ value: v, label: REPLY_FORMAT_LABELS[v].label, hint: REPLY_FORMAT_LABELS[v].hint }))}
      value={props.value}
      onChange={props.onChange}
      error={props.error}
    />
  );
}

export function CapabilityPicker(props: { values: Capability[]; onChange: (v: Capability[]) => void; hint?: string }) {
  return (
    <ChoiceChips<Capability>
      legend="What it is set up to do"
      hint={props.hint ?? 'These shape its instructions. Every Nexoran works in text for now; tools, files and web access are planned, not built.'}
      options={CAPABILITIES.map((c) => ({ value: c, label: CAPABILITY_LABELS[c] }))}
      values={props.values}
      onChange={props.onChange}
    />
  );
}
