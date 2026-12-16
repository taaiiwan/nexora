/**
 * Chat: one Nexoran, its conversations and the thread.
 *
 * URL: `#/app/nexorans/:id?c=<conversation id>` (`?c=new` is an empty draft chat).
 * Everything the screen knows comes through the Backend. It never builds a
 * prompt and never calls a model; replies are labelled "Demo reply" when a
 * development stand-in wrote them, and when no provider is connected the
 * composer says so instead of pretending.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { useApp } from '../app/context.tsx';
import { useAsync, useDocumentTitle } from '../app/hooks.ts';
import { navigate } from '../app/router.ts';
import { errorMessage, isBackendError } from '../lib/backend.ts';
import type { ChatTarget } from '../lib/backend.ts';
import { formatDate, plural, timeAgo } from '../lib/format.ts';
import { PROVIDER_SETUP_HELP } from '../lib/provider.ts';
import type { ProviderErrorCode } from '../lib/provider.ts';
import { LIMITS } from '../lib/types.ts';
import type { Conversation, Message } from '../lib/types.ts';
import { validateConversationTitle, validateMessage } from '../lib/validation.ts';
import { Avatar, Badge, Button, Dialog, ErrorState, LinkButton, LoadingState, Notice, Skeleton, Spinner, TextInput } from '../components/ui.tsx';
import { ConfirmDialog, VisibilityBadge } from '../components/nexoran.tsx';
import { IconArrowLeft, IconChat, IconCopy, IconEdit, IconPlus, IconSend, IconTrash } from '../components/icons.tsx';

const chatPath = (id: string, c?: string): string => `/app/nexorans/${encodeURIComponent(id)}${c ? `?c=${encodeURIComponent(c)}` : ''}`;

/** What the page shows about whoever the person is talking to. Saved ones carry no private fields. */
interface Who {
  name: string;
  role: string;
  description: string;
  available: boolean;
}

function whoIs(target: ChatTarget): Who {
  if (target.kind === 'own') return { name: target.assistant.name, role: target.assistant.role, description: target.assistant.description, available: true };
  if (target.listing) return { name: target.listing.name, role: target.listing.role, description: target.listing.description, available: target.available };
  return { name: 'A community Nexoran', role: 'No longer shared', description: '', available: false };
}

const dedupe = (list: Message[]): Message[] => {
  const seen = new Set<string>();
  return list.filter((m) => (seen.has(m.id) ? false : (seen.add(m.id), true)));
};

interface ReplyFailure {
  message: string;
  code?: ProviderErrorCode;
}

// ---------------------------------------------------------------------------
// Rename
// ---------------------------------------------------------------------------

function RenameDialog(props: { conversation: Conversation | null; onClose: () => void; onSaved: () => void }) {
  const { backend, toast } = useApp();
  const formId = useId();
  const c = props.conversation;
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!c) return;
    setTitle(c.title);
    setError(undefined);
    setBusy(false);
    // Reset only when a different conversation is offered.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c?.id]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!c || busy) return;
    const v = validateConversationTitle(title);
    if (!v.ok) {
      setError(v.errors.title);
      return;
    }
    setBusy(true);
    try {
      await backend.renameConversation(c.id, v.value);
      toast('success', 'Conversation renamed.');
      props.onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={!!c}
      onClose={() => {
        if (!busy) props.onClose();
      }}
      title="Rename conversation"
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={props.onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form={formId} variant="primary" loading={busy}>
            Save
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={(e) => void submit(e)} noValidate>
        <TextInput label="Title" value={title} onChange={(v) => { setTitle(v); setError(undefined); }} error={error} hint={`Up to ${LIMITS.conversationTitle} characters.`} required autoFocus />
      </form>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// The thread
// ---------------------------------------------------------------------------

function Bubble(props: { who: Who; message: Message; onCopy: (text: string) => void }) {
  const m = props.message;
  const mine = m.role === 'user';
  return (
    <article className={`chat-msg chat-msg--${mine ? 'user' : 'bot'}`} aria-label={mine ? 'You said' : `${props.who.name} said`}>
      {mine ? null : <Avatar name={props.who.name} size={30} className="chat-msg__avatar" />}
      <div className="chat-msg__body">
        <p className="chat-msg__meta">
          <span className="chat-msg__who">{mine ? 'You' : props.who.name}</span>
          {__NEXORA_DEMO__ && !mine && m.demo ? (
            <Badge tone="warn" title="Written from a template by the demo provider, not by an AI model.">
              Demo reply
            </Badge>
          ) : null}
          <time dateTime={m.createdAt} title={`${formatDate(m.createdAt)} ${new Date(m.createdAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`}>
            {timeAgo(m.createdAt)}
          </time>
        </p>
        <div className="chat-msg__text">{m.content}</div>
        {mine ? null : (
          <button type="button" className="chat-msg__copy" onClick={() => props.onCopy(m.content)} aria-label="Copy this reply">
            <IconCopy size={15} /> Copy
          </button>
        )}
      </div>
    </article>
  );
}

function ChatView(props: { id: string; conversationId?: string; target: ChatTarget; reloadTarget: () => void }) {
  const { id, target } = props;
  const { backend, provider, toast } = useApp();
  const who = whoIs(target);
  const own = target.kind === 'own';
  useDocumentTitle(`Chat with ${who.name}`);

  const convs = useAsync(() => backend.listConversations(id), [backend, id]);
  const list = convs.data;
  const conversationId = props.conversationId;
  const active: string | null = conversationId === 'new' ? null : (conversationId ?? (list && list.length ? list[0].id : null));
  const activeConv = list?.find((c) => c.id === active) ?? null;
  const listPending = conversationId === undefined && list === undefined && !convs.error;

  const [messages, setMessages] = useState<Message[]>([]);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadError, setLoadError] = useState<unknown>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [draft, setDraft] = useState('');
  const [composerError, setComposerError] = useState<string | undefined>();
  const [sendingFor, setSendingFor] = useState<string | null>(null);
  const [pendingText, setPendingText] = useState<string | null>(null);
  const [streaming, setStreaming] = useState('');
  const [failure, setFailure] = useState<ReplyFailure | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [renaming, setRenaming] = useState<Conversation | null>(null);
  const [deleting, setDeleting] = useState<Conversation | null>(null);

  const mounted = useRef(true);
  const abortRef = useRef<AbortController | null>(null);
  const activeRef = useRef<string | null>(active);
  activeRef.current = active;
  const skipLoad = useRef<string | null>(null);
  const stick = useRef(true);
  const threadRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const inputId = useId();

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      abortRef.current?.abort();
    };
  }, []);

  // A bare chat URL becomes the newest conversation's URL, so links and the back button stay stable.
  useEffect(() => {
    if (conversationId === undefined && list && list.length) navigate(chatPath(id, list[0].id), { replace: true });
  }, [conversationId, list, id]);

  // Load the thread whenever the open conversation changes.
  useEffect(() => {
    stick.current = true;
    if (skipLoad.current && skipLoad.current === active) {
      skipLoad.current = null;
      return;
    }
    setFailure(null);
    setComposerError(undefined);
    if (!active) {
      setMessages([]);
      setLoadError(null);
      setPhase('ready');
      return;
    }
    let cancelled = false;
    setPhase('loading');
    setLoadError(null);
    backend.getMessages(active).then(
      (m) => {
        if (cancelled) return;
        setMessages(m);
        setPhase('ready');
      },
      (e: unknown) => {
        if (cancelled) return;
        setLoadError(e);
        setPhase('error');
      },
    );
    return () => {
      cancelled = true;
    };
  }, [backend, active, reloadKey]);

  // Keep the newest message in view, unless the person has scrolled up to read.
  useLayoutEffect(() => {
    const el = threadRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages, pendingText, streaming, failure, phase, sendingFor]);

  // Grow the box with the text, up to a limit.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight + 2, 200)}px`;
  }, [draft]);

  const writable = who.available && provider.kind !== 'unconfigured';
  const last = messages[messages.length - 1];
  const needsReply = !sendingFor && phase === 'ready' && last?.role === 'user';
  const showingHere = sendingFor !== null && sendingFor === (active ?? 'new');
  const demoNow = provider.kind === 'demo';

  const finish = useCallback(() => {
    if (!mounted.current) return;
    setSendingFor(null);
    setPendingText(null);
    setStreaming('');
    abortRef.current = null;
    convs.reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [convs.reload]);

  const explain = (err: unknown): ReplyFailure => {
    if (isBackendError(err) && err.code === 'provider') {
      return { message: err.provider === 'aborted' ? 'You stopped the reply. Your message is saved.' : err.message, code: err.provider };
    }
    return { message: errorMessage(err) };
  };

  async function send() {
    if (sendingFor || !writable) return;
    const v = validateMessage(draft);
    if (!v.ok) {
      setComposerError(v.errors.message);
      inputRef.current?.focus();
      return;
    }
    const text = v.value;
    setComposerError(undefined);
    setFailure(null);
    const ac = new AbortController();
    abortRef.current = ac;
    let convId = active;
    let created = false;
    stick.current = true;
    setSendingFor(convId ?? 'new');
    setPendingText(text);
    setStreaming('');
    setDraft('');
    const here = () => activeRef.current === (created ? null : convId);
    try {
      if (!convId) {
        const c = await backend.createConversation(id);
        convId = c.id;
        created = true;
      }
      const res = await backend.sendMessage(convId, text, { signal: ac.signal, onPartial: (t) => mounted.current && setStreaming(t) });
      if (!mounted.current) return;
      if (here()) {
        setMessages((m) => dedupe([...m, res.userMessage, res.assistantMessage]));
        if (created) {
          skipLoad.current = convId;
          navigate(chatPath(id, convId), { replace: true });
        }
      }
    } catch (err) {
      if (!mounted.current) return;
      const stored = isBackendError(err) && err.code === 'provider' && convId !== null;
      if (stored && convId) {
        // The message is saved; only the reply failed. Show what is stored and offer a retry.
        try {
          const m = await backend.getMessages(convId);
          if (mounted.current && here()) setMessages(m);
        } catch {
          /* keep what is on screen */
        }
        if (mounted.current && here()) {
          if (created) {
            skipLoad.current = convId;
            navigate(chatPath(id, convId), { replace: true });
          }
          setFailure(explain(err));
        }
      } else {
        // Nothing was saved: give the text back so it is not lost.
        setDraft((d) => (d.trim() ? `${text}\n\n${d}` : text));
        setComposerError(errorMessage(err));
        if (created && convId) void backend.deleteConversation(convId).catch(() => undefined);
        if (isBackendError(err) && (err.code === 'unavailable' || err.code === 'not_found')) props.reloadTarget();
        inputRef.current?.focus();
      }
    } finally {
      finish();
    }
  }

  async function retry() {
    if (sendingFor || !writable || !active) return;
    const convId = active;
    const ac = new AbortController();
    abortRef.current = ac;
    stick.current = true;
    setFailure(null);
    setComposerError(undefined);
    setSendingFor(convId);
    setStreaming('');
    try {
      const res = await backend.retryReply(convId, { signal: ac.signal, onPartial: (t) => mounted.current && setStreaming(t) });
      if (mounted.current && activeRef.current === convId) setMessages((m) => dedupe([...m, res.assistantMessage]));
    } catch (err) {
      if (mounted.current && activeRef.current === convId) setFailure(explain(err));
      if (isBackendError(err) && err.code === 'unavailable') props.reloadTarget();
    } finally {
      finish();
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !(e.nativeEvent as unknown as { isComposing?: boolean }).isComposing) {
      e.preventDefault();
      void send();
    }
  }

  function copy(text: string) {
    const done = () => toast('success', 'Copied.');
    const fail = () => toast('error', 'Couldn’t copy. Select the text and copy it instead.');
    if (!navigator.clipboard) return fail();
    navigator.clipboard.writeText(text).then(done, fail);
  }

  function onThreadScroll() {
    const el = threadRef.current;
    if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  }

  function startNew() {
    setListOpen(false);
    navigate(chatPath(id, 'new'));
    inputRef.current?.focus();
  }

  const over = draft.trim().length - LIMITS.message;
  const showCount = draft.length > LIMITS.message * 0.8;

  const sidebar = (
    <nav className={`chat-side${listOpen ? ' is-open' : ''}`} aria-label="Conversations" id="chat-side">
      <div className="chat-side__head">
        <h2>Conversations</h2>
        {who.available ? (
          <Button variant="secondary" size="sm" icon={<IconPlus size={16} />} onClick={startNew}>
            New chat
          </Button>
        ) : null}
      </div>
      {convs.error && !list ? (
        <div className="chat-side__state">
          <p className="muted">We couldn’t load your conversations.</p>
          <Button variant="secondary" size="sm" onClick={convs.reload}>
            Try again
          </Button>
        </div>
      ) : !list ? (
        <div className="chat-side__state" aria-hidden="true">
          <Skeleton height={44} />
          <Skeleton height={44} />
        </div>
      ) : list.length === 0 ? (
        <p className="chat-side__empty muted">No conversations yet. Say hello to start one.</p>
      ) : (
        <ul className="chat-side__list">
          {list.map((c) => (
            <li key={c.id}>
              <a href={`#${chatPath(id, c.id)}`} className="chat-side__item" aria-current={c.id === active ? 'true' : undefined} onClick={() => setListOpen(false)}>
                <span className="chat-side__title">{c.title}</span>
                <span className="chat-side__when muted">{timeAgo(c.updatedAt)}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </nav>
  );

  const empty = phase === 'ready' && messages.length === 0 && !showingHere;

  return (
    <div className="chat">
      <header className="chat-head">
        <div className="chat-head__top">
          <LinkButton to="/app/nexorans" variant="ghost" size="sm" icon={<IconArrowLeft size={16} />} className="chat-head__back">
            My Nexorans
          </LinkButton>
          <button type="button" className="chat-head__toggle btn btn--ghost btn--sm" aria-expanded={listOpen} aria-controls="chat-side" onClick={() => setListOpen((o) => !o)}>
            <IconChat size={16} />
            Conversations{list ? ` (${list.length})` : ''}
          </button>
        </div>
        <div className="chat-head__main">
          <Avatar name={who.name} size={40} />
          <div className="chat-head__text">
            <h1 tabIndex={-1} data-page-title="">
              {who.name}
            </h1>
            <p className="chat-head__sub muted">
              {who.role}
              {target.kind === 'saved' ? ` · saved from the community${target.listing ? `, by ${target.listing.creatorName}` : ''}` : ''}
            </p>
          </div>
          <div className="chat-head__badges">
            {own ? <VisibilityBadge visibility={target.assistant.visibility} /> : <Badge tone={who.available ? 'blue' : 'warn'}>{who.available ? 'Saved' : 'No longer shared'}</Badge>}
          </div>
          <div className="chat-head__actions">
            {own ? (
              <LinkButton to={`/app/nexorans/${encodeURIComponent(id)}/edit`} variant="ghost" size="sm" icon={<IconEdit size={16} />}>
                Edit
              </LinkButton>
            ) : who.available ? (
              <LinkButton to={`/explore/${encodeURIComponent(id)}`} variant="ghost" size="sm">
                About it
              </LinkButton>
            ) : null}
          </div>
        </div>
      </header>

      <div className="chat-body">
        {sidebar}

        <section className="chat-main" aria-label={`Chat with ${who.name}`}>
          {activeConv ? (
            <div className="chat-convbar">
              <h2 className="chat-convbar__title" title={activeConv.title}>
                {activeConv.title}
              </h2>
              <div className="chat-convbar__actions">
                <Button variant="ghost" size="sm" icon={<IconEdit size={16} />} onClick={() => setRenaming(activeConv)} aria-label={`Rename “${activeConv.title}”`}>
                  Rename
                </Button>
                <Button variant="ghost" size="sm" icon={<IconTrash size={16} />} onClick={() => setDeleting(activeConv)} aria-label={`Delete “${activeConv.title}”`}>
                  Delete
                </Button>
              </div>
            </div>
          ) : null}

          <div className="chat-thread" ref={threadRef} onScroll={onThreadScroll}>
            <div className="chat-thread__inner">
              {listPending || phase === 'loading' ? (
                <div className="chat-thread__loading" role="status" aria-live="polite">
                  <Spinner size={18} /> <span>Loading the conversation…</span>
                </div>
              ) : phase === 'error' ? (
                <ErrorState
                  title={isBackendError(loadError) && loadError.code === 'not_found' ? 'We couldn’t find that conversation' : 'We couldn’t open the conversation'}
                  message={isBackendError(loadError) && loadError.code === 'not_found' ? 'It may have been deleted.' : errorMessage(loadError)}
                  onRetry={isBackendError(loadError) && loadError.code === 'not_found' ? undefined : () => setReloadKey((k) => k + 1)}
                  action={
                    <Button variant="secondary" onClick={startNew}>
                      Start a new chat
                    </Button>
                  }
                />
              ) : (
                <>
                  {empty ? (
                    <div className="chat-empty">
                      <Avatar name={who.name} size={56} />
                      <h2>Say hello to {who.name}</h2>
                      {who.description ? <p className="muted">{who.description}</p> : null}
                      <p className="muted chat-empty__tip">Enter sends your message. Shift and Enter start a new line.</p>
                    </div>
                  ) : null}

                  <div role="log" aria-label="Messages" aria-live="polite" aria-relevant="additions" className="chat-log">
                    {messages.map((m) => (
                      <Bubble key={m.id} who={who} message={m} onCopy={copy} />
                    ))}
                    {showingHere && pendingText ? (
                      <article className="chat-msg chat-msg--user chat-msg--pending" aria-label="You said">
                        <div className="chat-msg__body">
                          <p className="chat-msg__meta">
                            <span className="chat-msg__who">You</span>
                            <span className="muted">sending…</span>
                          </p>
                          <div className="chat-msg__text">{pendingText}</div>
                        </div>
                      </article>
                    ) : null}
                  </div>

                  {showingHere ? (
                    <div className="chat-msg chat-msg--bot chat-msg--streaming" aria-hidden={streaming ? true : undefined}>
                      <Avatar name={who.name} size={30} className="chat-msg__avatar" />
                      <div className="chat-msg__body">
                        <p className="chat-msg__meta">
                          <span className="chat-msg__who">{who.name}</span>
                          {__NEXORA_DEMO__ && demoNow ? <Badge tone="warn">Demo reply</Badge> : null}
                        </p>
                        {streaming ? (
                          <div className="chat-msg__text">{streaming}</div>
                        ) : (
                          <p className="chat-typing muted">
                            <Spinner size={14} /> {who.name} is replying…
                          </p>
                        )}
                      </div>
                    </div>
                  ) : null}
                  {showingHere ? (
                    <p className="sr-only" role="status">
                      {who.name} is replying.
                    </p>
                  ) : null}

                  {needsReply ? (
                    <div className="chat-noreply" role="alert">
                      <p>
                        <strong>No reply yet.</strong> {failure?.message ?? 'Your message is saved, but it has no reply.'}
                      </p>
                      {who.available && provider.kind !== 'unconfigured' ? (
                        <Button variant="secondary" size="sm" onClick={() => void retry()}>
                          Try again
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </>
              )}
            </div>
          </div>

          <div className="chat-composer">
            <div className="chat-composer__inner">
              {!who.available ? (
                <Notice tone="warn" title="This Nexoran is no longer shared">
                  Its creator unpublished it or deleted it. You can still read your conversations, but you can’t add to them or start new ones.
                  {' '}
                  <LinkButton to="/explore" variant="ghost" size="sm">
                    Browse Explore
                  </LinkButton>
                </Notice>
              ) : provider.kind === 'unconfigured' ? (
                <Notice tone="warn" title="No AI provider is connected">
                  {PROVIDER_SETUP_HELP} You can still read your earlier conversations.
                </Notice>
              ) : (
                <form
                  className="chat-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void send();
                  }}
                  noValidate
                >
                  {composerError ? (
                    <p className="chat-form__error" role="alert">
                      {composerError}
                    </p>
                  ) : null}
                  <div className="chat-form__row">
                    <label htmlFor={inputId} className="sr-only">
                      Message to {who.name}
                    </label>
                    <textarea
                      id={inputId}
                      ref={inputRef}
                      className="input input--area chat-form__input"
                      rows={1}
                      value={draft}
                      placeholder={`Message ${who.name}`}
                      onChange={(e) => {
                        setDraft(e.target.value);
                        if (composerError) setComposerError(undefined);
                      }}
                      onKeyDown={onKeyDown}
                      aria-invalid={composerError ? true : undefined}
                      aria-describedby={`${inputId}-hint`}
                    />
                    {sendingFor ? (
                      <Button type="button" variant="secondary" onClick={() => abortRef.current?.abort()}>
                        Stop
                      </Button>
                    ) : (
                      <Button type="submit" variant="primary" icon={<IconSend size={18} />} disabled={over > 0}>
                        Send
                      </Button>
                    )}
                  </div>
                  <p id={`${inputId}-hint`} className="chat-form__hint muted">
                    {__NEXORA_DEMO__ && demoNow ? 'Demo replies are written from templates, not by an AI model. ' : ''}
                    Enter to send, Shift and Enter for a new line.
                    {showCount ? (
                      <span className={over > 0 ? 'chat-form__count chat-form__count--over' : 'chat-form__count'}>
                        {' '}
                        {over > 0 ? `${plural(over, 'character')} over the limit.` : `${draft.trim().length.toLocaleString('en-GB')} / ${LIMITS.message.toLocaleString('en-GB')}`}
                      </span>
                    ) : null}
                  </p>
                </form>
              )}
            </div>
          </div>
        </section>
      </div>

      <RenameDialog
        conversation={renaming}
        onClose={() => setRenaming(null)}
        onSaved={() => {
          setRenaming(null);
          convs.reload();
        }}
      />
      <ConfirmDialog
        open={!!deleting}
        tone="danger"
        title="Delete this conversation?"
        description="Its messages are removed for good. The Nexoran itself is not affected."
        confirmLabel="Delete conversation"
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          await backend.deleteConversation(deleting.id);
          const rest = (list ?? []).filter((c) => c.id !== deleting.id);
          setDeleting(null);
          toast('success', 'Conversation deleted.');
          convs.reload();
          navigate(chatPath(id, rest.length ? rest[0].id : 'new'), { replace: true });
        }}
      >
        {deleting ? <p className="muted">“{deleting.title}”</p> : null}
      </ConfirmDialog>
    </div>
  );
}

/** Keyed by id so that switching Nexorans never shows the previous one's header while loading. */
export function Chat(props: { id: string; conversationId?: string }) {
  return <ChatLoader key={props.id} id={props.id} conversationId={props.conversationId} />;
}

function ChatLoader(props: { id: string; conversationId?: string }) {
  const { backend } = useApp();
  const target = useAsync(() => backend.getChatTarget(props.id), [backend, props.id]);

  if (target.loading && !target.data) {
    return (
      <div className="chat-state">
        <LoadingState page label="Opening chat…" />
      </div>
    );
  }
  if (target.error || !target.data) {
    const missing = isBackendError(target.error) && target.error.code === 'not_found';
    return (
      <div className="chat-state">
        <ErrorState
          page
          title={missing ? 'We couldn’t find that Nexoran' : 'We couldn’t open the chat'}
          message={missing ? 'It may have been deleted, or it may belong to someone else.' : errorMessage(target.error)}
          onRetry={missing ? undefined : target.reload}
          action={
            <LinkButton to="/app/nexorans" variant="secondary">
              Go to My Nexorans
            </LinkButton>
          }
        />
      </div>
    );
  }
  return <ChatView id={props.id} conversationId={props.conversationId} target={target.data} reloadTarget={target.reload} />;
}
