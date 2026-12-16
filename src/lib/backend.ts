/**
 * The Backend contract.
 *
 * Everything the interface needs from "the server" goes through this one
 * interface. Today it is implemented by the browser-only demo backend
 * (src/lib/demo/, data in localStorage, no real security). The production
 * implementation talks to Supabase (see supabase/ and docs/DATABASE.md) and
 * server-side model calls (server/). Pages must depend on this interface only.
 *
 * Behaviour every implementation must keep (the demo backend and its tests
 * are the executable specification):
 *  - Ownership is decided here, never by the caller. No method accepts an owner id.
 *  - Another person's private Nexoran, conversation or message behaves exactly
 *    like a missing one: `not_found`. Existence is never revealed.
 *  - Input is validated with src/lib/validation.ts and rejected as `invalid`
 *    with per-field messages.
 *  - Public data (PublicListing) never contains instructions, dos/donts, style
 *    notes, knowledge text, owner id or anything from conversations.
 *  - A Nexoran is never public unless its owner explicitly publishes it.
 *  - Messages written by a development stand-in are flagged `demo: true`.
 */
import type {
  Assistant,
  Category,
  Conversation,
  Message,
  PublicListing,
  ReportReason,
  SavedListing,
  Usage,
  User,
  AssistantConfig,
} from './types.ts';
import type { FieldErrors } from './validation.ts';
import type { ProviderErrorCode } from './provider.ts';

export type ErrorCode =
  /** Not signed in, session expired, or wrong email/password. */
  | 'unauthenticated'
  | 'forbidden'
  /** Missing, or not yours. */
  | 'not_found'
  /** Failed validation. `fields` says which inputs. */
  | 'invalid'
  /** E.g. the email is already registered. */
  | 'conflict'
  /** A cap was reached (for example the maximum number of Nexorans). */
  | 'limit'
  /** Too many requests. `retryAfterSeconds` says when to try again. */
  | 'rate_limited'
  /** Existed but is no longer available (a saved listing that was unpublished or deleted). */
  | 'unavailable'
  /** The model provider failed. `provider` carries the reason. */
  | 'provider'
  /** Sign-up worked but the email must be confirmed before signing in. Not a failure: show the message as information. */
  | 'confirm_email'
  | 'unexpected';

/** Thrown by every Backend method. `message` is written for people and shown as-is. */
export class BackendError extends Error {
  readonly code: ErrorCode;
  readonly fields: FieldErrors | undefined;
  readonly retryAfterSeconds: number | undefined;
  readonly provider: ProviderErrorCode | undefined;
  constructor(
    code: ErrorCode,
    message: string,
    extra: { fields?: FieldErrors; retryAfterSeconds?: number; provider?: ProviderErrorCode } = {},
  ) {
    super(message);
    this.name = 'BackendError';
    this.code = code;
    this.fields = extra.fields;
    this.retryAfterSeconds = extra.retryAfterSeconds;
    this.provider = extra.provider;
  }
}

export const isBackendError = (e: unknown): e is BackendError => e instanceof BackendError;

/** Any code, any thrown value, as a sentence a person can read. */
export function errorMessage(e: unknown, fallback = 'Something went wrong. Please try again.'): string {
  return e instanceof Error && e.message ? e.message : fallback;
}

export interface Session {
  user: User;
  /** ISO time. After this the session is gone and getSession() returns null. */
  expiresAt: string;
}

/** What My Nexorans lists: the Nexoran plus a little activity. */
export interface AssistantListItem extends Assistant {
  conversationCount: number;
  lastMessageAt: string | null;
}

/**
 * What a chat is with. `own`: the person's own Nexoran. `saved`: a community
 * Nexoran they saved (a reference: they can chat but never see its
 * instructions). A saved one has `available: false` once the creator
 * unpublishes or deletes it: history stays readable, new messages are refused.
 */
export type ChatTarget =
  | { kind: 'own'; assistant: Assistant }
  | { kind: 'saved'; listing: PublicListing | null; assistantId: string; available: boolean; savedAt: string };

export interface SendResult {
  conversation: Conversation;
  userMessage: Message;
  assistantMessage: Message;
}

export interface SendOptions {
  signal?: AbortSignal;
  /** Receives the reply so far while it is produced. */
  onPartial?: (textSoFar: string) => void;
}

export interface ListingQuery {
  /** Matches name, description, role, expertise and category, case-insensitively. */
  search?: string;
  category?: Category | null;
}

export interface PublishInput {
  category: Category;
  /** The name shown to the community. Chosen at publish time; never the email. */
  creatorName: string;
  /** Must be true: the person confirmed they understand this becomes public. */
  acknowledged: true;
}

export interface SignUpInput {
  email: string;
  password: string;
  displayName: string;
}

export interface Backend {
  /** `demo`: everything lives in this browser. `supabase`: the real thing. Drives the demo banner. */
  readonly mode: 'demo' | 'supabase';

  // ---- Session ----------------------------------------------------------
  /** The current session, or null if signed out or expired. Never throws for "no session". */
  getSession(): Promise<Session | null>;
  /** `invalid` (fields) or `conflict` (field `email`). Signs in on success. */
  signUp(input: SignUpInput): Promise<Session>;
  /** `unauthenticated` with a generic message ("Email or password is incorrect."): never says which was wrong. */
  signIn(input: { email: string; password: string }): Promise<Session>;
  signOut(): Promise<void>;
  /** Fires when the session starts, ends or expires, including from another tab. Returns an unsubscribe function. */
  onSessionChange(listener: (session: Session | null) => void): () => void;
  updateProfile(input: { displayName: string }): Promise<User>;
  /** Removes the account and everything it owns: Nexorans, conversations, saved references, listings. */
  deleteAccount(): Promise<void>;
  getUsage(): Promise<Usage>;

  // ---- Nexorans (own) -----------------------------------------------------
  /** Newest first. */
  listAssistants(): Promise<AssistantListItem[]>;
  getAssistant(id: string): Promise<Assistant>;
  /** `limit` once LIMITS.maxAssistants is reached. Always private; publishing is a separate, explicit step. */
  createAssistant(config: AssistantConfig): Promise<Assistant>;
  /** Editing a public Nexoran changes its public fields immediately; the edit screen must say so. */
  updateAssistant(id: string, config: AssistantConfig): Promise<Assistant>;
  /** Also removes its conversations and unpublishes it; people who saved it see it as unavailable. */
  deleteAssistant(id: string): Promise<void>;

  // ---- Chat ---------------------------------------------------------------
  /** Works for the person's own Nexorans and for saved community ones. `not_found` otherwise. */
  getChatTarget(assistantId: string): Promise<ChatTarget>;
  /** Newest activity first. */
  listConversations(assistantId: string): Promise<Conversation[]>;
  /** `unavailable` for a saved Nexoran that is no longer public. */
  createConversation(assistantId: string): Promise<Conversation>;
  /** Oldest first. Readable even when a saved Nexoran has become unavailable. */
  getMessages(conversationId: string): Promise<Message[]>;
  renameConversation(id: string, title: string): Promise<Conversation>;
  deleteConversation(id: string): Promise<void>;
  /**
   * Stores the person's message, asks the provider, stores and returns the reply.
   * Order of checks: session, validation (`invalid`), ownership/availability,
   * rate limit (`rate_limited`, message NOT stored). The system prompt is
   * built here from the saved configuration (buildSystemPrompt), never by the caller.
   * If the provider fails the person's message stays stored and a BackendError
   * with code `provider` (and `provider` = the reason) is thrown, so the thread
   * can show it with a retry. The first message of a conversation also titles it.
   */
  sendMessage(conversationId: string, content: string, opts?: SendOptions): Promise<SendResult>;
  /** Asks again for a reply to the last message when it is the person's and has no reply (after a provider error). */
  retryReply(conversationId: string, opts?: SendOptions): Promise<SendResult>;

  // ---- Community ------------------------------------------------------------
  /** Makes a Nexoran public. Requires `acknowledged: true`. Returns what the community will see. */
  publish(assistantId: string, input: PublishInput): Promise<PublicListing>;
  unpublish(assistantId: string): Promise<void>;
  /** Public. No sign-in needed. Most saved first, then newest. */
  listListings(query?: ListingQuery): Promise<PublicListing[]>;
  /** Public. `not_found` if it is not currently published. */
  getListing(id: string): Promise<PublicListing>;
  /** Saves a reference. Idempotent. Cannot save your own. */
  saveListing(id: string): Promise<void>;
  unsaveListing(id: string): Promise<void>;
  listSaved(): Promise<SavedListing[]>;
  /** Cannot report your own. Rate limited. */
  reportListing(id: string, report: { reason: ReportReason; details?: string }): Promise<void>;
}

/** Web Storage-shaped, so tests can pass an in-memory one. */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Browser storage keys. The demo backend and the drafts use exactly these. */
/** The demo build's keys. Not part of the production bundle. */
export const DEMO_STORAGE_KEYS = {
  db: 'nexora.demo.db.v1',
  session: 'nexora.demo.session.v1',
  bannerDismissed: 'nexora.banner.dismissed',
} as const;

export const STORAGE_KEYS = {
  /** localStorage. The signed-in session of the real (Supabase) backend: tokens and the person's name and email. */
  auth: 'nexora.auth.v1',
  /** sessionStorage. JSON `{ step: GuidedStep, answers: GuidedAnswers }`. */
  guidedDraft: 'nexora.draft.guided.v1',
  /** sessionStorage. JSON `{ text: string }`: the free-text description (also written by the landing-page builder). */
  describeDraft: 'nexora.draft.describe.v1',
  /** sessionStorage. JSON `{ source: 'guided' | 'describe', config: AssistantConfig }`: what the shared review screen edits. */
  reviewDraft: 'nexora.draft.review.v1',
} as const;
