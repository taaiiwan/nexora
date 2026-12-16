/**
 * Validation and normalisation, shared by the forms (so people get feedback
 * as they type) and by every Backend implementation (so the server never
 * trusts the client). Pure functions: no DOM, no storage.
 *
 * Error messages are written for people and shown as-is.
 */
import {
  CAPABILITIES,
  CATEGORIES,
  LIMITS,
  REPLY_FORMATS,
  REPLY_LENGTHS,
  REPORT_REASONS,
  TONES,
} from './types.ts';
import type { AssistantConfig, Category, ReportReason } from './types.ts';

/** field name -> message. The keys match AssistantConfig / form field names. */
export type FieldErrors = Record<string, string>;
export type Validated<T> = { ok: true; value: T } | { ok: false; errors: FieldErrors };

// Control characters other than tab and newline are never wanted in user text.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/** One line: control characters removed, whitespace collapsed, trimmed. */
export const cleanLine = (v: unknown): string =>
  typeof v === 'string' ? v.replace(CONTROL, '').replace(/\s+/g, ' ').trim() : '';

/** Multi-line text: newlines kept (at most one blank line in a row), trailing spaces removed. */
export const cleanText = (v: unknown): string =>
  typeof v === 'string'
    ? v
        .replace(/\r\n?/g, '\n')
        .replace(CONTROL, '')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
    : '';

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v);

export function normaliseEmail(v: unknown): string {
  return cleanLine(v).toLowerCase();
}

/** Returns an error message, or null when fine. */
export function emailError(v: unknown): string | null {
  const e = normaliseEmail(v);
  if (!e) return 'Enter your email address.';
  if (e.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) return 'Enter a valid email address, like name@example.com.';
  return null;
}

export function passwordError(v: unknown): string | null {
  if (typeof v !== 'string' || !v) return 'Enter a password.';
  if (v.length < LIMITS.passwordMin) return `Use at least ${LIMITS.passwordMin} characters.`;
  if (v.length > LIMITS.passwordMax) return `Use ${LIMITS.passwordMax} characters or fewer.`;
  return null;
}

export function validateDisplayName(v: unknown): Validated<string> {
  const s = cleanLine(v);
  if (s.length < LIMITS.displayNameMin || s.length > LIMITS.displayNameMax) {
    return { ok: false, errors: { displayName: `Use ${LIMITS.displayNameMin}–${LIMITS.displayNameMax} characters for your name.` } };
  }
  return { ok: true, value: s };
}

export interface SignUpFields {
  email: string;
  password: string;
  displayName: string;
}

export function validateSignUp(raw: unknown): Validated<SignUpFields> {
  const r = isObject(raw) ? raw : {};
  const errors: FieldErrors = {};
  const e = emailError(r.email);
  if (e) errors.email = e;
  const p = passwordError(r.password);
  if (p) errors.password = p;
  const n = validateDisplayName(r.displayName);
  if (!n.ok) Object.assign(errors, n.errors);
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { email: normaliseEmail(r.email), password: String(r.password), displayName: (n as { ok: true; value: string }).value } };
}

/** Normalises a list of short tags: trimmed, de-duplicated (case-insensitive), capped. */
export function cleanTags(v: unknown): string[] {
  const list = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[,\n]/) : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const t = cleanLine(item).slice(0, LIMITS.expertiseLen);
    const k = t.toLowerCase();
    if (!t || seen.has(k)) continue;
    seen.add(k);
    out.push(t);
    if (out.length >= LIMITS.expertiseMax) break;
  }
  return out;
}

const range = (label: string, min: number, max: number) => `${label} must be ${min}–${max} characters.`;

/** Validates and normalises everything a person writes when making or editing a Nexoran. */
export function validateAssistantConfig(raw: unknown): Validated<AssistantConfig> {
  const r = isObject(raw) ? raw : {};
  const errors: FieldErrors = {};

  const name = cleanLine(r.name);
  if (name.length < LIMITS.nameMin || name.length > LIMITS.nameMax) errors.name = range('The name', LIMITS.nameMin, LIMITS.nameMax);

  const description = cleanLine(r.description);
  if (!description) errors.description = 'Add a short description of what it does.';
  else if (description.length > LIMITS.description) errors.description = `Keep the description under ${LIMITS.description} characters.`;

  const role = cleanLine(r.role);
  if (!role) errors.role = 'Say who it is, for example "Patient maths tutor".';
  else if (role.length > LIMITS.role) errors.role = `Keep the role under ${LIMITS.role} characters.`;

  const purpose = cleanText(r.purpose);
  if (!purpose) errors.purpose = 'Say what it should help with.';
  else if (purpose.length > LIMITS.purpose) errors.purpose = `Keep the purpose under ${LIMITS.purpose} characters.`;

  const optional = (key: 'audience' | 'knowledge' | 'styleNotes' | 'dos' | 'donts', max: number, label: string): string => {
    const v = key === 'audience' ? cleanLine(r[key]) : cleanText(r[key]);
    if (v.length > max) errors[key] = `Keep ${label} under ${max} characters.`;
    return v;
  };
  const audience = optional('audience', LIMITS.audience, 'the audience');
  const knowledge = optional('knowledge', LIMITS.knowledge, 'what it should know');
  const styleNotes = optional('styleNotes', LIMITS.styleNotes, 'the style notes');
  const dos = optional('dos', LIMITS.dos, 'what it should do');
  const donts = optional('donts', LIMITS.donts, 'what it should avoid');

  const expertise = cleanTags(r.expertise);

  const personality = Array.isArray(r.personality) ? [...new Set(r.personality.filter((t) => oneOf(TONES, t)))] : [];
  if (personality.length < 1 || personality.length > 3) errors.personality = 'Choose one to three tones.';

  const replyLength = oneOf(REPLY_LENGTHS, r.replyLength) ? r.replyLength : null;
  if (!replyLength) errors.replyLength = 'Choose how long replies should be.';
  const replyFormat = oneOf(REPLY_FORMATS, r.replyFormat) ? r.replyFormat : null;
  if (!replyFormat) errors.replyFormat = 'Choose a reply format.';

  const capabilities = Array.isArray(r.capabilities) ? [...new Set(r.capabilities.filter((c) => oneOf(CAPABILITIES, c)))] : [];

  const instructions = cleanText(r.instructions);
  if (instructions.length < 20) errors.instructions = 'The instructions are empty or too short. Use "Rebuild from my answers" to regenerate them.';
  else if (instructions.length > LIMITS.instructions) errors.instructions = `Keep the instructions under ${LIMITS.instructions} characters.`;

  if (Object.keys(errors).length || !replyLength || !replyFormat) return { ok: false, errors };
  return {
    ok: true,
    value: {
      name,
      description,
      role,
      purpose,
      audience,
      knowledge,
      expertise,
      personality: personality as AssistantConfig['personality'],
      replyLength,
      replyFormat,
      styleNotes,
      capabilities: capabilities as AssistantConfig['capabilities'],
      dos,
      donts,
      instructions,
      model: { provider: 'default', model: null },
    },
  };
}

export interface PublishFields {
  category: Category;
  creatorName: string;
  acknowledged: true;
}

export function validatePublish(raw: unknown): Validated<PublishFields> {
  const r = isObject(raw) ? raw : {};
  const errors: FieldErrors = {};
  const category = oneOf(CATEGORIES, r.category) ? r.category : null;
  if (!category) errors.category = 'Choose a category so people can find it.';
  const creatorName = cleanLine(r.creatorName);
  if (creatorName.length < LIMITS.displayNameMin || creatorName.length > LIMITS.displayNameMax) {
    errors.creatorName = `Use ${LIMITS.displayNameMin}–${LIMITS.displayNameMax} characters for the name shown to others.`;
  }
  if (r.acknowledged !== true) errors.acknowledged = 'Tick the box to confirm you want this to be public.';
  if (Object.keys(errors).length || !category) return { ok: false, errors };
  return { ok: true, value: { category, creatorName, acknowledged: true } };
}

export function validateMessage(raw: unknown): Validated<string> {
  const s = cleanText(raw);
  if (!s) return { ok: false, errors: { message: 'Write a message first.' } };
  if (s.length > LIMITS.message) {
    return { ok: false, errors: { message: `That message is too long. The limit is ${LIMITS.message.toLocaleString('en-GB')} characters.` } };
  }
  return { ok: true, value: s };
}

export function validateConversationTitle(raw: unknown): Validated<string> {
  const s = cleanLine(raw).slice(0, LIMITS.conversationTitle);
  if (!s) return { ok: false, errors: { title: 'Give the conversation a title.' } };
  return { ok: true, value: s };
}

export interface ReportFields {
  reason: ReportReason;
  details: string;
}

export function validateReport(raw: unknown): Validated<ReportFields> {
  const r = isObject(raw) ? raw : {};
  const errors: FieldErrors = {};
  const reason = oneOf(REPORT_REASONS, r.reason) ? r.reason : null;
  if (!reason) errors.reason = 'Choose a reason.';
  const details = cleanText(r.details);
  if (details.length > LIMITS.reportDetails) errors.details = `Keep the details under ${LIMITS.reportDetails} characters.`;
  if (Object.keys(errors).length || !reason) return { ok: false, errors };
  return { ok: true, value: { reason, details } };
}
