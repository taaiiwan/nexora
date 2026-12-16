/**
 * Plain-language labels for the option lists in types.ts. Kept apart from the
 * domain model so wording can change without touching data shapes.
 */
import type { ReplyFormat, ReplyLength, Tone } from './types.ts';

export const TONE_LABELS: Record<Tone, { label: string; hint: string }> = {
  friendly: { label: 'Friendly', hint: 'Warm and approachable' },
  professional: { label: 'Professional', hint: 'Polished and businesslike' },
  playful: { label: 'Playful', hint: 'Light, with a little humour' },
  direct: { label: 'Direct', hint: 'Straight to the point' },
  calm: { label: 'Calm', hint: 'Steady and unhurried' },
  encouraging: { label: 'Encouraging', hint: 'Supportive and motivating' },
  formal: { label: 'Formal', hint: 'Precise and respectful' },
};

export const REPLY_LENGTH_LABELS: Record<ReplyLength, { label: string; hint: string }> = {
  brief: { label: 'Brief', hint: 'Short answers' },
  balanced: { label: 'Balanced', hint: 'As long as needed' },
  detailed: { label: 'Detailed', hint: 'Thorough, with reasoning' },
};

export const REPLY_FORMAT_LABELS: Record<ReplyFormat, { label: string; hint: string }> = {
  plain: { label: 'Plain prose', hint: 'Flowing text' },
  structured: { label: 'Structured', hint: 'Headings and lists' },
};
