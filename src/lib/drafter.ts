/**
 * The drafter: turns what a person tells us into a structured AssistantConfig.
 *
 * Both creation routes end here and produce exactly the same shape, so they
 * share one review-and-save screen:
 *   guided questions  -> draftFromGuided(answers)
 *   free-text         -> draftFromDescription(text)
 *
 * HONESTY: the drafter is template- and rule-based. It is NOT an AI model and
 * the UI must say so (DRAFTER_NOTE). It never calls a provider. Its output is
 * a first draft that the person reviews and edits before anything is saved.
 */
import { CAPABILITY_LABELS, LIMITS, TONES } from './types.ts';
import type { AssistantConfig, Capability, ReplyFormat, ReplyLength, Tone } from './types.ts';
import { cleanLine, cleanTags, cleanText } from './validation.ts';
import type { FieldErrors } from './validation.ts';

export const DRAFTER_NOTE = 'Drafted from templates, not by an AI model. Edit anything.';

/** Free-text description limits. */
export const DESCRIBE_MIN = 20;
export const DESCRIBE_MAX = 1200;

/** One answer set per guided step. Steps: 1 help with, 2 audience, 3 knowledge, 4 communication, 5 do and avoid, 6 name. Step 7 is the shared review. */
export interface GuidedAnswers {
  /** Step 1: what should it help with? */
  helpWith: string;
  /** Step 2: who will use it? (optional) */
  audience: string;
  /** Step 3: what should it know, in ordinary words? (optional) */
  knowledge: string;
  /** Step 3: short topics, at most LIMITS.expertiseMax. */
  expertise: string[];
  /** Step 4: one to three. */
  tones: Tone[];
  replyLength: ReplyLength;
  replyFormat: ReplyFormat;
  styleNotes: string;
  /** Step 5: what it should always do / must avoid, and what it is set up to do. */
  capabilities: Capability[];
  dos: string;
  donts: string;
  /** Step 6: what should it be called? */
  name: string;
}

export type GuidedStep = 1 | 2 | 3 | 4 | 5 | 6;
export const GUIDED_STEPS: readonly GuidedStep[] = [1, 2, 3, 4, 5, 6];

/** A blank starting point (friendly tone, balanced length, plain format). */
export function emptyGuidedAnswers(): GuidedAnswers {
  return {
    helpWith: '',
    audience: '',
    knowledge: '',
    expertise: [],
    tones: ['friendly'],
    replyLength: 'balanced',
    replyFormat: 'plain',
    styleNotes: '',
    capabilities: [],
    dos: '',
    donts: '',
    name: '',
  };
}

const tooLong = (label: string, max: number) => `Keep ${label} under ${max} characters.`;

/** Field errors for ONE step (keys are GuidedAnswers field names). Empty object means the step may continue. */
export function guidedStepErrors(step: GuidedStep, a: GuidedAnswers): FieldErrors {
  const e: FieldErrors = {};
  switch (step) {
    case 1: {
      const v = cleanText(a.helpWith);
      if (v.length < 10) e.helpWith = 'Say what it should help with, in a sentence or two.';
      else if (v.length > LIMITS.purpose) e.helpWith = tooLong('this answer', LIMITS.purpose);
      break;
    }
    case 2:
      if (cleanLine(a.audience).length > LIMITS.audience) e.audience = tooLong('this answer', LIMITS.audience);
      break;
    case 3:
      if (cleanText(a.knowledge).length > LIMITS.knowledge) e.knowledge = tooLong('this answer', LIMITS.knowledge);
      if (a.expertise.length > LIMITS.expertiseMax) e.expertise = `Choose up to ${LIMITS.expertiseMax} topics.`;
      break;
    case 4:
      if (a.tones.length < 1 || a.tones.length > 3) e.tones = 'Choose one to three tones.';
      if (cleanText(a.styleNotes).length > LIMITS.styleNotes) e.styleNotes = tooLong('the style notes', LIMITS.styleNotes);
      break;
    case 5:
      if (cleanText(a.dos).length > LIMITS.dos) e.dos = tooLong('this answer', LIMITS.dos);
      if (cleanText(a.donts).length > LIMITS.donts) e.donts = tooLong('this answer', LIMITS.donts);
      break;
    case 6: {
      const n = cleanLine(a.name);
      if (n.length < LIMITS.nameMin || n.length > LIMITS.nameMax) e.name = `The name must be ${LIMITS.nameMin}–${LIMITS.nameMax} characters.`;
      break;
    }
  }
  return e;
}

/** Error message for a free-text description, or null when it is usable (DESCRIBE_MIN..DESCRIBE_MAX characters). */
export function describeError(text: string): string | null {
  const n = cleanText(text).length;
  if (n < DESCRIBE_MIN) return `Write a little more (at least ${DESCRIBE_MIN} characters): who it helps, what it does and how it should sound.`;
  if (n > DESCRIBE_MAX) return `Keep it under ${DESCRIBE_MAX.toLocaleString('en-GB')} characters. You can add detail on the review screen.`;
  return null;
}

// ---------------------------------------------------------------------------
// Small text helpers
// ---------------------------------------------------------------------------

const STOP = new Set(
  'a an the and or but of for to in on at by with from into about that this these those it its is are be been being as who which what when how so than then too very just also not no any some all your you my me our their them they we i help helps helping helper assistant assistants ai tool chat bot want need make makes making give gives use using used can could should would will please always never ask keep like love one things thing way lot more most much many such own really simple simply new good great clear clearly revise understand learn plan write create build improve practise practice prepare manage organise organize find get do have take students student kids children parents teachers beginners learners professionals customers teams managers step steps way ways'.split(' '),
);
const ROLE_NOUNS = new Set(['tutor', 'coach', 'helper', 'editor', 'planner', 'reviewer', 'guide', 'buddy', 'mentor', 'partner', 'writer', 'assistant', 'teacher', 'trainer']);
const ADJECTIVES_TO_DROP = new Set(['rough', 'raw', 'messy', 'long', 'short', 'quick', 'simple', 'new', 'small', 'big', 'good', 'great', 'little']);

const upperFirst = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : s);
const lowerFirst = (s: string): string => (s ? s[0].toLowerCase() + s.slice(1) : s);
const titleCase = (s: string): string => s.replace(/\b([a-z])([a-z'’-]*)/gi, (_m, a: string, b: string) => a.toUpperCase() + b.toLowerCase());
const words = (s: string): string[] => cleanLine(s).match(/[A-Za-z][A-Za-z'’-]*/g) ?? [];
/** Words that name a subject: original spelling kept ("GCSE"), filler, tones and role nouns left out. */
const topicWords = (s: string): string[] =>
  words(s).filter((w) => {
    const l = w.toLowerCase();
    return l.length >= 3 && !STOP.has(l) && !ROLE_NOUNS.has(l) && !ADJECTIVES_TO_DROP.has(l) && !(TONES as readonly string[]).includes(l) && !Object.values(TONE_WORDS).some((re) => re.test(l));
  });
const clip = (s: string, max: number): string => (s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`);
const endSentence = (s: string): string => (/[.!?…]$/.test(s) ? s : `${s}.`);

/** First clause of a "what should it help with" answer, without the leading "help me/people with". */
function topicOf(helpWith: string): string {
  let t = cleanLine(helpWith).split(/[.;\n]/)[0] ?? '';
  t = t.replace(/^(?:i\s+(?:want|need)\s+(?:it\s+)?to\s+)?(?:help(?:ing|s)?|assist(?:ing|s)?|support(?:ing|s)?)\s+(?:me|us|people|users|students|anyone|others|them|my\s+\w+)?\s*(?:to|with|in|understand|learn)?\s*/i, '');
  return t.replace(/^(?:an?|the)\s+/i, '').trim();
}

/** "Patient maths tutor" from "a patient maths tutor for ..." and similar openings. Empty when nothing sensible is found. */
function roleFromText(text: string): string {
  const first = cleanLine(text).split(/(?<=[.!?])\s/)[0] ?? '';
  const m = first.match(/^(?:an?|the|my)\s+([a-z][\w'’ -]{2,60}?)(?=\s+(?:for|that|who|which|to|of|helps?|can|will|should)\b|[,.:;]|$)/i);
  const role = m ? cleanLine(m[1]) : '';
  const generic = /^(?:ai\s+)?(?:assistant|helper|bot|chatbot|tool|ai|nexoran)$/i;
  if (role && !generic.test(role)) return upperFirst(role);
  // "An assistant that turns rough meeting notes into ...": use the thing it works on.
  const obj = first.match(/\bthat\s+\w+s\s+([a-z][\w'’ -]{2,40}?)(?=\s+(?:into|with|to|from|for|and|so|in)\b|[,.]|$)/i);
  if (obj) {
    const w = cleanLine(obj[1]).split(' ').filter((x) => !ADJECTIVES_TO_DROP.has(x.toLowerCase()));
    if (w.length) return upperFirst(`${w.join(' ')} assistant`);
  }
  return '';
}

function roleFromHelpWith(helpWith: string): string {
  const topic = topicOf(helpWith);
  const w = topicWords(topic).slice(-2);
  if (!w.length) return 'Helpful assistant';
  return upperFirst(`${w.join(' ')} assistant`);
}

/** A few name ideas (2 to 5) from the step 1 and 2 answers. */
export function suggestNames(a: Pick<GuidedAnswers, 'helpWith' | 'audience'>): string[] {
  const topic = topicWords(topicOf(a.helpWith)).slice(-1)[0] ?? topicWords(a.audience).slice(-1)[0] ?? '';
  const out = topic
    ? ['Guide', 'Coach', 'Buddy', 'Mentor', 'Helper'].map((s) => `${upperFirst(topic)} ${s}`)
    : ['Nexo', 'Guide', 'Helper'];
  return out.filter((n) => n.length >= LIMITS.nameMin && n.length <= LIMITS.nameMax).slice(0, 5);
}

// ---------------------------------------------------------------------------
// Instructions
// ---------------------------------------------------------------------------

const LENGTH_SENTENCE: Record<ReplyLength, string> = {
  brief: 'Keep replies short unless asked for more.',
  balanced: 'Make replies as long as they need to be.',
  detailed: 'Give thorough replies with reasoning and examples.',
};
const FORMAT_SENTENCE: Record<ReplyFormat, string> = {
  plain: 'Write in plain prose.',
  structured: 'Use short headings and lists where they help.',
};

const article = (s: string): string => (/^[aeiou]/i.test(s) ? 'an' : 'a');

/** Rebuilds the `instructions` text from the other fields (the review screen's "Rebuild from my answers"). */
export function composeInstructions(
  c: Omit<AssistantConfig, 'instructions' | 'model'> & Partial<Pick<AssistantConfig, 'instructions' | 'model'>>,
): string {
  const name = cleanLine(c.name) || 'this Nexoran';
  const role = cleanLine(c.role);
  const lines: string[] = [];
  lines.push(role ? `You are ${name}, ${article(role)} ${lowerFirst(role)}.` : `You are ${name}.`);
  if (cleanText(c.purpose)) lines.push(`Your purpose: ${cleanText(c.purpose)}`);
  if (cleanLine(c.audience)) lines.push(`You are talking with: ${cleanLine(c.audience)}.`);
  if (cleanText(c.knowledge)) lines.push(`What you know: ${cleanText(c.knowledge)}`);
  if (c.expertise?.length) lines.push(`Areas of expertise: ${c.expertise.join(', ')}.`);
  const tone = (c.personality ?? []).join(', ');
  lines.push(`How you communicate: ${tone ? `${tone} tone. ` : ''}${LENGTH_SENTENCE[c.replyLength] ?? LENGTH_SENTENCE.balanced} ${FORMAT_SENTENCE[c.replyFormat] ?? FORMAT_SENTENCE.plain}`);
  if (cleanText(c.styleNotes)) lines.push(`Style notes: ${cleanText(c.styleNotes)}`);
  if (cleanText(c.dos)) lines.push(`Always: ${cleanText(c.dos)}`);
  if (cleanText(c.donts)) lines.push(`Never: ${cleanText(c.donts)}`);
  if (c.capabilities?.length) lines.push(`You are set up to: ${c.capabilities.map((k) => CAPABILITY_LABELS[k]?.toLowerCase()).filter(Boolean).join('; ')}.`);
  lines.push('If a request is outside your role, say so briefly and offer what you can help with. If you are not sure, say so instead of guessing.');
  return clip(lines.join('\n\n'), LIMITS.instructions);
}

// ---------------------------------------------------------------------------
// Drafting
// ---------------------------------------------------------------------------

function describeFor(helpWith: string, audience: string): string {
  const base = endSentence(upperFirst(cleanLine(helpWith).split(/(?<=[.!?])\s/)[0] ?? ''));
  const aud = cleanLine(audience);
  const withAud = aud ? `${base} For ${lowerFirst(aud)}.` : base;
  return clip(withAud.length <= LIMITS.description ? withAud : base, LIMITS.description);
}

/** Always returns something that passes validateAssistantConfig when the answers pass every step. */
export function draftFromGuided(a: GuidedAnswers): AssistantConfig {
  const helpWith = cleanText(a.helpWith);
  const role = clip(roleFromHelpWith(helpWith), LIMITS.role);
  const base: Omit<AssistantConfig, 'instructions'> = {
    name: clip(cleanLine(a.name) || suggestNames(a)[0] || 'My Nexoran', LIMITS.nameMax),
    description: describeFor(helpWith, a.audience),
    role,
    purpose: clip(helpWith, LIMITS.purpose),
    audience: clip(cleanLine(a.audience), LIMITS.audience),
    knowledge: clip(cleanText(a.knowledge), LIMITS.knowledge),
    expertise: cleanTags(a.expertise),
    personality: a.tones.length ? a.tones.slice(0, 3) : ['friendly'],
    replyLength: a.replyLength,
    replyFormat: a.replyFormat,
    styleNotes: clip(cleanText(a.styleNotes), LIMITS.styleNotes),
    capabilities: [...new Set(a.capabilities)],
    dos: clip(cleanText(a.dos), LIMITS.dos),
    donts: clip(cleanText(a.donts), LIMITS.donts),
    model: { provider: 'default', model: null },
  };
  return { ...base, instructions: composeInstructions(base) };
}

const TONE_WORDS: Record<Tone, RegExp> = {
  friendly: /\b(friendly|warm|kind|welcoming|approachable)\b/i,
  professional: /\b(professional|businesslike|polished)\b/i,
  playful: /\b(playful|fun|witty|humou?r(?:ous)?|light-hearted|cheeky)\b/i,
  direct: /\b(direct|blunt|straight(?:forward| to the point)?|no-nonsense|to the point)\b/i,
  calm: /\b(calm|patient|gentle|relaxed|soothing)\b/i,
  encouraging: /\b(encouraging|supportive|motivating|motivational|positive|upbeat)\b/i,
  formal: /\b(formal|respectful|courteous)\b/i,
};

const CAPABILITY_WORDS: Record<Capability, RegExp> = {
  explain: /\b(explain|explanation|teach|tutor|understand|clarif)/i,
  summarise: /\b(summar[iy]s?e?|summary|recap|condense|digest)/i,
  brainstorm: /\b(brainstorm|ideas?|suggest|inspire|inspiration)/i,
  draft: /\b(draft|write|rewrite|edit|proofread|polish|compose)/i,
  review: /\b(review|feedback|critique|check|evaluate|assess)/i,
  plan: /\b(plan|schedule|organi[sz]e|itinerary|next steps|prioriti[sz]e)/i,
  coach: /\b(coach|step by step|step-by-step|guide|mentor|walk (?:me|them|you) through)/i,
  quiz: /\b(quiz|test (?:me|my|their|understanding)|practice questions|flashcards?)/i,
  translate: /\b(translat|language|spanish|french|german|arabic|italian)/i,
};

const NEGATIVE = /\b(never|don['’]t|do not|doesn['’]t|avoid|without|no jargon|not to|must not|shouldn['’]t)\b/i;
const POSITIVE_LEAD = /^(?:and\s+)?(?:always|make sure|keep|ask|explain|use|suggest|give|check|start|end|offer|stay|be|remind|focus|include|summari[sz]e|list|show)\b/i;

/** Reads ordinary language (role, audience, tone, length, do/don't phrases) and fills the same structure. */
export function draftFromDescription(text: string): AssistantConfig {
  const t = cleanText(text);
  const firstSentence = cleanLine(t.split(/(?<=[.!?])\s|\n/)[0] ?? t);

  const role = clip(roleFromText(t) || roleFromHelpWith(firstSentence), LIMITS.role);
  const aud = firstSentence.match(/\bfor\s+([^.,;:]{3,90})/i);
  const audience = aud ? clip(cleanLine(aud[1]), LIMITS.audience) : '';

  const personality = (Object.keys(TONE_WORDS) as Tone[]).filter((k) => TONE_WORDS[k].test(t)).slice(0, 3);
  const replyLength: ReplyLength = /\b(brief|short|concise|succinct|to the point|quick)\b/i.test(t) ? 'brief' : /\b(detailed|thorough|in-depth|in depth|comprehensive)\b/i.test(t) ? 'detailed' : 'balanced';
  const replyFormat: ReplyFormat = /\b(bullets?|bulleted|lists?|structured|headings?|tables?|numbered)\b/i.test(t) && !/\bplain (?:text|prose)\b/i.test(t) ? 'structured' : 'plain';
  const capabilities = (Object.keys(CAPABILITY_WORDS) as Capability[]).filter((k) => CAPABILITY_WORDS[k].test(t)).slice(0, 4);

  // Sentences and clauses that read like instructions become "always" and "never" lists.
  const clauses = t
    .split(/[.;\n]|,\s*(?:and\s+)?(?=(?:always|never|don['’]t|do not|avoid|no|ask|keep|explain|use|suggest|make sure)\b)|\s+and\s+(?=(?:never|don['’]t|do not|avoid)\b)/i)
    .map((c) => cleanLine(c).replace(/^and\s+/i, ''))
    .filter((c) => c.length > 3);
  const donts: string[] = [];
  const dos: string[] = [];
  for (const c of clauses) {
    if (NEGATIVE.test(c)) donts.push(upperFirst(c));
    else if (POSITIVE_LEAD.test(c) && !/\btone\b/i.test(c)) dos.push(upperFirst(c));
  }

  const topic = topicWords(role).slice(0, 3);
  const nameWords = topicWords(role).slice(-2);
  const name = clip(nameWords.length ? titleCase(`${nameWords.join(' ')} ${/\b(tutor|coach|editor|planner|helper|reviewer|guide|buddy|mentor|partner|writer|assistant)\b/i.exec(role)?.[1] ?? 'Guide'}`.replace(/\b(\w+) \1\b/i, '$1')) : 'My Nexoran', LIMITS.nameMax);

  const base: Omit<AssistantConfig, 'instructions'> = {
    name,
    description: clip(endSentence(upperFirst(firstSentence)), LIMITS.description),
    role,
    purpose: clip(t, LIMITS.purpose),
    audience,
    knowledge: '',
    expertise: cleanTags(topic),
    personality: personality.length ? personality : ['friendly'],
    replyLength,
    replyFormat,
    styleNotes: '',
    capabilities,
    dos: clip(dos.map(endSentence).join(' '), LIMITS.dos),
    donts: clip(donts.map(endSentence).join(' '), LIMITS.donts),
    model: { provider: 'default', model: null },
  };
  return { ...base, instructions: composeInstructions(base) };
}

export interface DescribeExample {
  /** Short chip label, e.g. "Study buddy". */
  label: string;
  text: string;
}

/** Example descriptions for the landing builder and the describe page. Real and usable, not filler. */
export const DESCRIBE_EXAMPLES: readonly DescribeExample[] = [
  {
    label: 'Study buddy',
    text: 'A patient maths tutor for secondary school students. Explain things step by step, ask one question at a time, keep a calm and encouraging tone, and never just give the final answer.',
  },
  {
    label: 'Meeting notes',
    text: 'An assistant that turns rough meeting notes into a clear summary with decisions, owners and next steps. Direct and brief. Keep it in plain text, no jargon.',
  },
  {
    label: 'Recipe helper',
    text: 'A friendly home-cooking helper for busy parents. Suggest simple dinners from whatever ingredients I have, keep steps short, and avoid anything that needs special equipment.',
  },
];
