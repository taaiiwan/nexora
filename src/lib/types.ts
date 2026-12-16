/**
 * Nexora domain model.
 *
 * One place for the shapes the whole product agrees on: the UI, the demo
 * backend, the validators and the Supabase schema (supabase/migrations) all
 * mirror these. Terminology: Nexora is the platform, a Nexoran is one assistant.
 * (The code keeps the neutral word "assistant" so it stays readable.)
 */

export const SAMPLE_OWNER_ID = 'nexora-samples';
export const SAMPLE_CREATOR_NAME = 'Nexora samples';

/** How a Nexoran sounds. One to three. */
export const TONES = ['friendly', 'professional', 'playful', 'direct', 'calm', 'encouraging', 'formal'] as const;
export type Tone = (typeof TONES)[number];

export const REPLY_LENGTHS = ['brief', 'balanced', 'detailed'] as const;
export type ReplyLength = (typeof REPLY_LENGTHS)[number];

export const REPLY_FORMATS = ['plain', 'structured'] as const;
export type ReplyFormat = (typeof REPLY_FORMATS)[number];

/**
 * What a Nexoran is set up to do. These shape instructions only: today every
 * Nexoran is text-in, text-out. Tools, files and web access are planned, not built.
 */
export const CAPABILITIES = [
  'explain',
  'summarise',
  'brainstorm',
  'draft',
  'review',
  'plan',
  'coach',
  'quiz',
  'translate',
] as const;
export type Capability = (typeof CAPABILITIES)[number];

export const CAPABILITY_LABELS: Record<Capability, string> = {
  explain: 'Explain things clearly',
  summarise: 'Summarise text',
  brainstorm: 'Brainstorm ideas',
  draft: 'Draft and rewrite',
  review: 'Review and give feedback',
  plan: 'Plan and organise',
  coach: 'Coach step by step',
  quiz: 'Quiz and test understanding',
  translate: 'Translate and adapt language',
};

export const CATEGORIES = ['Writing', 'Learning', 'Work', 'Coding', 'Creative', 'Planning', 'Lifestyle', 'Other'] as const;
export type Category = (typeof CATEGORIES)[number];

export const VISIBILITIES = ['private', 'public'] as const;
export type Visibility = (typeof VISIBILITIES)[number];

/** Field limits shared by the forms, the validators and the database checks. */
export const LIMITS = {
  nameMin: 2,
  nameMax: 60,
  description: 240,
  role: 120,
  purpose: 400,
  audience: 200,
  knowledge: 600,
  instructions: 4000,
  styleNotes: 400,
  dos: 600,
  donts: 600,
  expertiseMax: 8,
  expertiseLen: 32,
  message: 4000,
  displayNameMin: 2,
  displayNameMax: 40,
  passwordMin: 8,
  passwordMax: 128,
  maxAssistants: 50,
  conversationTitle: 80,
  reportDetails: 500,
  /** Messages and replies counted in one rolling window. A send and its reply count as two, so ten exchanges a minute. */
  messagesPerWindow: 20,
  windowSeconds: 60,
} as const;

/** Model configuration. Only the platform default exists today; the field keeps the door open. */
export interface ModelConfig {
  provider: 'default';
  model: string | null;
}

/** The part of a Nexoran a person writes or edits. Both creation routes produce exactly this. */
export interface AssistantConfig {
  name: string;
  /** One or two sentences; shown on cards and, if published, to the community. */
  description: string;
  /** Who it is, e.g. "Patient maths tutor". */
  role: string;
  /** What it helps with. */
  purpose: string;
  /** Who will use it. */
  audience: string;
  /** What it should know, in ordinary words. */
  knowledge: string;
  expertise: string[];
  personality: Tone[];
  replyLength: ReplyLength;
  replyFormat: ReplyFormat;
  styleNotes: string;
  capabilities: Capability[];
  /** What it should always do. */
  dos: string;
  /** What it must avoid. */
  donts: string;
  /** The generated instructions, editable. Private: never part of a public listing. */
  instructions: string;
  model: ModelConfig;
}

export interface Assistant extends AssistantConfig {
  id: string;
  ownerId: string;
  visibility: Visibility;
  category: Category | null;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
}

export interface Conversation {
  id: string;
  assistantId: string;
  ownerId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export type MessageRole = 'user' | 'assistant';

export interface Message {
  id: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  /** True when a development stand-in wrote the reply, not a real model. Always shown to the person. */
  demo: boolean;
  createdAt: string;
}

/**
 * What the community may see about a published Nexoran. Deliberately has no
 * instructions, dos/donts, style notes, knowledge text or owner id.
 */
export interface PublicListing {
  id: string;
  name: string;
  description: string;
  role: string;
  purpose: string;
  category: Category;
  expertise: string[];
  personality: Tone[];
  capabilities: Capability[];
  creatorName: string;
  sample: boolean;
  publishedAt: string;
  saveCount: number;
}

/** A Nexoran someone saved from the community. A reference, not a copy. */
export interface SavedListing {
  listing: PublicListing | null;
  assistantId: string;
  savedAt: string;
  /** False once the creator unpublishes or deletes it. */
  available: boolean;
}

export interface User {
  id: string;
  email: string;
  displayName: string;
  createdAt: string;
}

export interface Usage {
  assistants: number;
  maxAssistants: number;
  messages24h: number;
  characters24h: number;
}

export const REPORT_REASONS = ['spam', 'harmful', 'impersonation', 'private-info', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

/** Whether a listing is a built-in sample (clearly labelled in the UI) or made by a person. */
export const isSampleOwner = (ownerId: string): boolean => ownerId === SAMPLE_OWNER_ID;
