/**
 * Unfinished work kept in sessionStorage so a refresh or a wrong turn does not
 * lose it: the free-text description, the guided answers, and the config on the
 * review screen. Stored data can be stale or hand-edited, so everything read
 * back is checked and coerced to the right shape; anything unusable is ignored.
 */
import { STORAGE_KEYS } from './backend.ts';
import type { KeyValueStorage } from './backend.ts';
import { emptyGuidedAnswers, GUIDED_STEPS } from './drafter.ts';
import type { GuidedAnswers, GuidedStep } from './drafter.ts';
import { CAPABILITIES, REPLY_FORMATS, REPLY_LENGTHS, TONES } from './types.ts';
import type { AssistantConfig, Capability, ReplyFormat, ReplyLength, Tone } from './types.ts';

export type ReviewSource = 'guided' | 'describe';

export interface GuidedDraft {
  step: GuidedStep;
  answers: GuidedAnswers;
}

export interface ReviewDraft {
  source: ReviewSource;
  config: AssistantConfig;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
const oneOf = <T extends string>(list: readonly T[], v: unknown, fallback: T): T => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : fallback);
const listOf = <T extends string>(list: readonly T[], v: unknown): T[] =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is T => typeof x === 'string' && (list as readonly string[]).includes(x)))] : [];
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

function readJson(storage: KeyValueStorage, key: string): unknown {
  try {
    const raw = storage.getItem(key);
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

function writeJson(storage: KeyValueStorage, key: string, value: unknown): void {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be full or blocked; the draft is a convenience, not required.
  }
}

// ---- Describe -----------------------------------------------------------------

export function readDescribeDraft(storage: KeyValueStorage): string {
  const v = readJson(storage, STORAGE_KEYS.describeDraft);
  return isObject(v) ? str(v.text) : '';
}

export function writeDescribeDraft(storage: KeyValueStorage, text: string): void {
  writeJson(storage, STORAGE_KEYS.describeDraft, { text });
}

// ---- Guided -------------------------------------------------------------------

export function coerceAnswers(raw: unknown): GuidedAnswers {
  const base = emptyGuidedAnswers();
  if (!isObject(raw)) return base;
  const tones = listOf<Tone>(TONES, raw.tones).slice(0, 3);
  return {
    helpWith: str(raw.helpWith),
    audience: str(raw.audience),
    knowledge: str(raw.knowledge),
    expertise: strings(raw.expertise),
    tones: tones.length ? tones : base.tones,
    replyLength: oneOf<ReplyLength>(REPLY_LENGTHS, raw.replyLength, base.replyLength),
    replyFormat: oneOf<ReplyFormat>(REPLY_FORMATS, raw.replyFormat, base.replyFormat),
    styleNotes: str(raw.styleNotes),
    capabilities: listOf<Capability>(CAPABILITIES, raw.capabilities),
    dos: str(raw.dos),
    donts: str(raw.donts),
    name: str(raw.name),
  };
}

export function readGuidedDraft(storage: KeyValueStorage): GuidedDraft | null {
  const v = readJson(storage, STORAGE_KEYS.guidedDraft);
  if (!isObject(v)) return null;
  const step = (GUIDED_STEPS as readonly number[]).includes(v.step as number) ? (v.step as GuidedStep) : 1;
  return { step, answers: coerceAnswers(v.answers) };
}

export function writeGuidedDraft(storage: KeyValueStorage, draft: GuidedDraft): void {
  writeJson(storage, STORAGE_KEYS.guidedDraft, draft);
}

/** True when there is guided progress worth offering to continue (something was typed or the person moved on). */
export function guidedDraftHasProgress(d: GuidedDraft | null): boolean {
  if (!d) return false;
  return d.step > 1 || d.answers.helpWith.trim().length > 0;
}

// ---- Review -------------------------------------------------------------------

/** Always returns a complete config shape; fields that are missing or the wrong type become empty. Not validated. */
export function coerceConfig(raw: unknown): AssistantConfig {
  const r = isObject(raw) ? raw : {};
  const personality = listOf<Tone>(TONES, r.personality).slice(0, 3);
  return {
    name: str(r.name),
    description: str(r.description),
    role: str(r.role),
    purpose: str(r.purpose),
    audience: str(r.audience),
    knowledge: str(r.knowledge),
    expertise: strings(r.expertise),
    personality: personality.length ? personality : ['friendly'],
    replyLength: oneOf<ReplyLength>(REPLY_LENGTHS, r.replyLength, 'balanced'),
    replyFormat: oneOf<ReplyFormat>(REPLY_FORMATS, r.replyFormat, 'plain'),
    styleNotes: str(r.styleNotes),
    capabilities: listOf<Capability>(CAPABILITIES, r.capabilities),
    dos: str(r.dos),
    donts: str(r.donts),
    instructions: str(r.instructions),
    model: { provider: 'default', model: null },
  };
}

export function readReviewDraft(storage: KeyValueStorage): ReviewDraft | null {
  const v = readJson(storage, STORAGE_KEYS.reviewDraft);
  if (!isObject(v) || !isObject(v.config)) return null;
  return { source: v.source === 'describe' ? 'describe' : 'guided', config: coerceConfig(v.config) };
}

export function writeReviewDraft(storage: KeyValueStorage, draft: ReviewDraft): void {
  writeJson(storage, STORAGE_KEYS.reviewDraft, draft);
}

/** After a successful save, or when the person starts over. */
export function clearDrafts(storage: KeyValueStorage, which: ReadonlyArray<'describe' | 'guided' | 'review'> = ['describe', 'guided', 'review']): void {
  for (const k of which) {
    try {
      storage.removeItem(k === 'describe' ? STORAGE_KEYS.describeDraft : k === 'guided' ? STORAGE_KEYS.guidedDraft : STORAGE_KEYS.reviewDraft);
    } catch {
      // ignore
    }
  }
}
