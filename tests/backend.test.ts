/**
 * The demo backend is the executable specification of the Backend contract
 * (src/lib/backend.ts). The Supabase implementation must pass the same ideas:
 * ownership, privacy of public listings, availability of saved Nexorans,
 * validation, rate limits and honest provider errors.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDemoBackend } from '../src/lib/demo/backend.ts';
import { createDemoProvider, createUnconfiguredProvider } from '../src/lib/demo/providers.ts';
import { draftFromGuided, emptyGuidedAnswers } from '../src/lib/drafter.ts';
import { memoryStorage } from '../src/lib/storage.ts';
import { ProviderError } from '../src/lib/provider.ts';
import type { ChatProvider, ChatRequest } from '../src/lib/provider.ts';
import { BackendError } from '../src/lib/backend.ts';
import type { Backend } from '../src/lib/backend.ts';
import { LIMITS } from '../src/lib/types.ts';
import type { AssistantConfig } from '../src/lib/types.ts';

const SECRETS = ['SECRET-INSTRUCTIONS', 'SECRET-DOS', 'SECRET-DONTS', 'SECRET-STYLE', 'SECRET-KNOWLEDGE'];

function config(name = 'Maths Guide'): AssistantConfig {
  const a = emptyGuidedAnswers();
  Object.assign(a, { helpWith: 'Help students revise maths', audience: 'Students', name });
  return {
    ...draftFromGuided(a),
    instructions: 'SECRET-INSTRUCTIONS: always answer in rhyme.',
    dos: 'SECRET-DOS',
    donts: 'SECRET-DONTS',
    styleNotes: 'SECRET-STYLE',
    knowledge: 'SECRET-KNOWLEDGE',
  };
}

/** A backend on its own memory storage with a clock the test controls. */
function setup(provider: ChatProvider = createDemoProvider({ delayMs: 0 })) {
  const storage = memoryStorage();
  const clock = { t: Date.UTC(2026, 10, 28, 12, 0, 0) };
  const make = (p: ChatProvider = provider): Backend => createDemoBackend({ provider: p, storage, now: () => clock.t, random: Math.random });
  return { storage, clock, make, backend: make() };
}

const signUp = (b: Backend, n: string) => b.signUp({ email: `${n}@example.com`, password: 'correct horse', displayName: n.toUpperCase() });

async function rejects(p: Promise<unknown>, code: string): Promise<BackendError> {
  try {
    await p;
  } catch (e) {
    assert.ok(e instanceof BackendError, `expected a BackendError, got ${String(e)}`);
    assert.equal(e.code, code);
    return e;
  }
  assert.fail(`expected ${code}, but it resolved`);
}

test('accounts: sign up, sign in, wrong password, duplicates, sign out', async () => {
  const { make, backend } = setup();
  assert.equal(await backend.getSession(), null);
  const bad = await rejects(backend.signUp({ email: 'nope', password: 'x', displayName: '' }), 'invalid');
  assert.ok(bad.fields?.email && bad.fields?.password && bad.fields?.displayName);
  const s = await signUp(backend, 'ada');
  assert.equal(s.user.email, 'ada@example.com');
  assert.equal((await backend.getSession())?.user.displayName, 'ADA');
  const dup = await rejects(backend.signUp({ email: ' ADA@example.com ', password: 'another pass', displayName: 'Other' }), 'conflict');
  assert.ok(dup.fields?.email);
  await backend.signOut();
  assert.equal(await backend.getSession(), null);
  const wrongPw = await rejects(backend.signIn({ email: 'ada@example.com', password: 'wrong password' }), 'unauthenticated');
  const noUser = await rejects(backend.signIn({ email: 'nobody@example.com', password: 'wrong password' }), 'unauthenticated');
  assert.equal(wrongPw.message, noUser.message, 'the message must not reveal which part was wrong');
  await backend.signIn({ email: 'ada@example.com', password: 'correct horse' });
  // A reloaded page (a new backend on the same storage) is still signed in.
  assert.equal((await make().getSession())?.user.email, 'ada@example.com');
  await rejects(make().listAssistants().then(() => make().signOut().then(() => make().listAssistants())), 'unauthenticated');
});

test('passwords are never stored in the clear', async () => {
  const { storage, backend } = setup();
  await backend.signUp({ email: 'ada@example.com', password: 'correct horse', displayName: 'Ada' });
  const raw = [...Array(1)].map(() => storage.getItem('nexora.demo.db.v1') ?? '').join('');
  assert.ok(raw.includes('ada@example.com'));
  assert.ok(!raw.includes('correct horse'));
});

test('sessions expire', async () => {
  const { clock, backend } = setup();
  await signUp(backend, 'ada');
  assert.ok(await backend.getSession());
  clock.t += 9 * 60 * 60 * 1000;
  assert.equal(await backend.getSession(), null);
  await rejects(backend.listAssistants(), 'unauthenticated');
});

test('a Nexoran is private by default and validated', async () => {
  const { backend } = setup();
  await signUp(backend, 'ada');
  const a = await backend.createAssistant(config());
  assert.equal(a.visibility, 'private');
  assert.equal(a.category, null);
  assert.equal(a.publishedAt, null);
  const err = await rejects(backend.createAssistant({ ...config(), name: 'x', personality: [] }), 'invalid');
  assert.ok(err.fields?.name && err.fields?.personality);
  const list = await backend.listAssistants();
  assert.equal(list.length, 1);
  assert.equal(list[0].conversationCount, 0);
  const edited = await backend.updateAssistant(a.id, { ...config(), name: 'Renamed Guide' });
  assert.equal(edited.name, 'Renamed Guide');
  assert.equal(edited.visibility, 'private');
});

test('another person’s Nexoran, conversation and messages look like missing ones', async () => {
  const { make, backend } = setup();
  await signUp(backend, 'ada');
  const a = await backend.createAssistant(config());
  const c = await backend.createConversation(a.id);
  await backend.sendMessage(c.id, 'Hello there');
  await backend.signOut();

  const bob = make();
  await signUp(bob, 'bob');
  assert.deepEqual(await bob.listAssistants(), []);
  await rejects(bob.getAssistant(a.id), 'not_found');
  await rejects(bob.updateAssistant(a.id, config()), 'not_found');
  await rejects(bob.deleteAssistant(a.id), 'not_found');
  await rejects(bob.getChatTarget(a.id), 'not_found');
  await rejects(bob.listConversations(a.id), 'not_found');
  await rejects(bob.createConversation(a.id), 'not_found');
  await rejects(bob.getMessages(c.id), 'not_found');
  await rejects(bob.sendMessage(c.id, 'hi'), 'not_found');
  await rejects(bob.renameConversation(c.id, 'mine now'), 'not_found');
  await rejects(bob.deleteConversation(c.id), 'not_found');
  await rejects(bob.publish(a.id, { category: 'Learning', creatorName: 'Bob', acknowledged: true }), 'not_found');
  await rejects(bob.getListing(a.id), 'not_found');
});

test('publishing needs an explicit yes, and a listing never contains anything private', async () => {
  const { backend } = setup();
  const s = await signUp(backend, 'ada');
  const a = await backend.createAssistant(config());
  const missing = await rejects(backend.publish(a.id, { category: 'Learning', creatorName: 'Ada L.', acknowledged: false as unknown as true }), 'invalid');
  assert.ok(missing.fields?.acknowledged);
  assert.deepEqual((await backend.listListings()).filter((l) => !l.sample), [], 'nothing is public until it is published');

  const listing = await backend.publish(a.id, { category: 'Learning', creatorName: 'Ada L.', acknowledged: true });
  assert.equal(listing.creatorName, 'Ada L.');
  assert.equal(listing.sample, false);

  const everything = JSON.stringify([listing, await backend.getListing(a.id), await backend.listListings()]);
  for (const secret of SECRETS) assert.ok(!everything.includes(secret), `${secret} leaked into public data`);
  assert.ok(!everything.includes(s.user.id), 'the owner id leaked into public data');
  assert.ok(!everything.includes('ada@example.com'), 'the email leaked into public data');
  for (const key of ['instructions', 'dos', 'donts', 'styleNotes', 'knowledge', 'ownerId']) {
    assert.ok(!(key in listing), `PublicListing must not have "${key}"`);
  }

  await backend.unpublish(a.id);
  await rejects(backend.getListing(a.id), 'not_found');
  assert.equal((await backend.getAssistant(a.id)).visibility, 'private');
});

test('the community shows labelled samples, with search and category filters', async () => {
  const { backend } = setup();
  const all = await backend.listListings();
  assert.ok(all.length >= 6);
  assert.ok(all.every((l) => l.sample && l.creatorName === 'Nexora samples' && l.saveCount === 0));
  assert.ok((await backend.listListings({ category: 'Coding' })).every((l) => l.category === 'Coding'));
  const hits = await backend.listListings({ search: 'SPANISH' });
  assert.ok(hits.length >= 1 && hits.every((l) => /spanish/i.test(JSON.stringify(l))));
  assert.deepEqual(await backend.listListings({ search: 'zzzz-no-match' }), []);
  assert.ok(!JSON.stringify(all).includes('You are '), 'sample instructions stay private too');
});

test('saving a community Nexoran is a reference, and it becomes unavailable when unpublished', async () => {
  const { make, backend } = setup();
  await signUp(backend, 'ada');
  const a = await backend.createAssistant(config());
  await backend.publish(a.id, { category: 'Learning', creatorName: 'Ada L.', acknowledged: true });
  await rejects(backend.saveListing(a.id), 'forbidden');
  await backend.signOut();

  const bob = make();
  await signUp(bob, 'bob');
  await bob.saveListing(a.id);
  await bob.saveListing(a.id); // idempotent
  assert.equal((await bob.getListing(a.id)).saveCount, 1);
  const target = await bob.getChatTarget(a.id);
  assert.ok(target.kind === 'saved' && target.available && target.listing?.name === 'Maths Guide');
  assert.ok(!JSON.stringify(target).includes('SECRET'), 'a saver never sees the creator’s instructions');
  const conv = await bob.createConversation(a.id);
  const sent = await bob.sendMessage(conv.id, 'Can you help me?');
  assert.equal(sent.assistantMessage.demo, true);
  assert.equal((await bob.listSaved()).length, 1);

  // Ada unpublishes: Bob keeps his history but cannot continue.
  const ada = make();
  await ada.signIn({ email: 'ada@example.com', password: 'correct horse' });
  await ada.unpublish(a.id);
  const again = make();
  await again.signIn({ email: 'bob@example.com', password: 'correct horse' });
  const saved = await again.listSaved();
  assert.equal(saved[0].available, false);
  assert.equal(saved[0].listing, null);
  const t2 = await again.getChatTarget(a.id);
  assert.ok(t2.kind === 'saved' && !t2.available && t2.listing === null);
  assert.equal((await again.getMessages(conv.id)).length, 2, 'history stays readable');
  await rejects(again.sendMessage(conv.id, 'Still there?'), 'unavailable');
  await rejects(again.createConversation(a.id), 'unavailable');
  await again.unsaveListing(a.id);
  assert.equal((await again.listSaved()).length, 0);
});

test('chat: messages are stored, the thread is titled, replies are labelled as demo', async () => {
  const { backend } = setup();
  await signUp(backend, 'ada');
  const a = await backend.createAssistant(config());
  const c = await backend.createConversation(a.id);
  assert.equal(c.title, 'New conversation');
  const r = await backend.sendMessage(c.id, '  How do I add fractions?  ');
  assert.equal(r.userMessage.content, 'How do I add fractions?');
  assert.equal(r.userMessage.role, 'user');
  assert.equal(r.assistantMessage.role, 'assistant');
  assert.equal(r.assistantMessage.demo, true);
  assert.match(r.assistantMessage.content, /demo reply/i);
  assert.equal(r.conversation.title, 'How do I add fractions?');
  const msgs = await backend.getMessages(c.id);
  assert.deepEqual(msgs.map((m) => m.role), ['user', 'assistant']);
  await rejects(backend.sendMessage(c.id, '   '), 'invalid');
  await rejects(backend.sendMessage(c.id, 'x'.repeat(LIMITS.message + 1)), 'invalid');
  const renamed = await backend.renameConversation(c.id, 'Fractions');
  assert.equal(renamed.title, 'Fractions');
  assert.equal((await backend.listAssistants())[0].conversationCount, 1);
  await backend.deleteConversation(c.id);
  await rejects(backend.getMessages(c.id), 'not_found');
});

test('the system prompt is built on the server side from the saved configuration', async () => {
  const seen: ChatRequest[] = [];
  const spy: ChatProvider = { id: 'spy', label: 'Spy', kind: 'live', complete: async (req) => (seen.push(req), { text: 'A real-looking reply.' }) };
  const { backend } = setup(spy);
  await signUp(backend, 'ada');
  const a = await backend.createAssistant(config());
  const c = await backend.createConversation(a.id);
  const first = await backend.sendMessage(c.id, 'First question');
  assert.equal(first.assistantMessage.demo, false, 'only the demo provider marks replies as demo');
  await backend.sendMessage(c.id, 'Second question');
  assert.match(seen[0].system, /Platform rules/);
  assert.match(seen[0].system, /SECRET-INSTRUCTIONS/, 'the model gets the instructions');
  assert.equal(seen[0].history.length, 0);
  assert.deepEqual(seen[1].history.map((t) => t.content), ['First question', 'A real-looking reply.']);
  assert.equal(seen[1].message, 'Second question');
});

test('a provider failure keeps the person’s message and can be retried', async () => {
  let fail: ProviderError | null = new ProviderError('unavailable', 'The provider is down.');
  const flaky: ChatProvider = { id: 'flaky', label: 'Flaky', kind: 'live', complete: async () => { if (fail) throw fail; return { text: 'Back again.' }; } };
  const { backend } = setup(flaky);
  await signUp(backend, 'ada');
  const a = await backend.createAssistant(config());
  const c = await backend.createConversation(a.id);
  const e = await rejects(backend.sendMessage(c.id, 'Are you there?'), 'provider');
  assert.equal(e.provider, 'unavailable');
  let msgs = await backend.getMessages(c.id);
  assert.deepEqual(msgs.map((m) => m.role), ['user'], 'the message stays stored without a reply');
  fail = null;
  const r = await backend.retryReply(c.id);
  assert.equal(r.assistantMessage.content, 'Back again.');
  msgs = await backend.getMessages(c.id);
  assert.deepEqual(msgs.map((m) => m.role), ['user', 'assistant']);
  await rejects(backend.retryReply(c.id), 'invalid');
});

test('with no provider configured the answer is setup guidance, never an invented reply', async () => {
  const { backend } = setup(createUnconfiguredProvider());
  await signUp(backend, 'ada');
  const a = await backend.createAssistant(config());
  const c = await backend.createConversation(a.id);
  const e = await rejects(backend.sendMessage(c.id, 'Hello?'), 'provider');
  assert.equal(e.provider, 'not_configured');
  assert.match(e.message, /AI_API_KEY/);
  assert.equal((await backend.getMessages(c.id)).filter((m) => m.role === 'assistant').length, 0);
});

test('rate limit: the next message is refused and not stored, then allowed again', async () => {
  const { clock, backend } = setup();
  await signUp(backend, 'ada');
  const a = await backend.createAssistant(config());
  const c = await backend.createConversation(a.id);
  for (let i = 0; i < LIMITS.messagesPerWindow / 2; i++) await backend.sendMessage(c.id, `message ${i}`); // each send counts the message and its reply
  const e = await rejects(backend.sendMessage(c.id, 'one too many'), 'rate_limited');
  assert.ok((e.retryAfterSeconds ?? 0) >= 1);
  assert.ok(!(await backend.getMessages(c.id)).some((m) => m.content === 'one too many'));
  clock.t += (LIMITS.windowSeconds + 1) * 1000;
  await backend.sendMessage(c.id, 'fine now');
  const usage = await backend.getUsage();
  assert.equal(usage.assistants, 1);
  assert.ok(usage.messages24h > 0 && usage.characters24h > 0);
});

test('the number of Nexorans is capped', async () => {
  const { backend } = setup();
  await signUp(backend, 'ada');
  for (let i = 0; i < LIMITS.maxAssistants; i++) await backend.createAssistant(config(`Guide ${i + 10}`));
  await rejects(backend.createAssistant(config('One more')), 'limit');
});

test('reports: need a reason, not your own, rate limited', async () => {
  const { make, backend } = setup();
  await signUp(backend, 'ada');
  const mine = await backend.createAssistant(config());
  await backend.publish(mine.id, { category: 'Learning', creatorName: 'Ada', acknowledged: true });
  await rejects(backend.reportListing(mine.id, { reason: 'spam' }), 'forbidden');
  await backend.signOut();
  const bob = make();
  await signUp(bob, 'bob');
  await rejects(bob.reportListing(mine.id, { reason: 'nonsense' as never }), 'invalid');
  for (let i = 0; i < 5; i++) await bob.reportListing(mine.id, { reason: 'spam', details: 'looks wrong' });
  await rejects(bob.reportListing(mine.id, { reason: 'spam' }), 'rate_limited');
});

test('deleting a Nexoran removes its conversations and unpublishes it for everyone', async () => {
  const { make, backend } = setup();
  await signUp(backend, 'ada');
  const a = await backend.createAssistant(config());
  await backend.publish(a.id, { category: 'Learning', creatorName: 'Ada', acknowledged: true });
  const c = await backend.createConversation(a.id);
  await backend.sendMessage(c.id, 'hello');
  await backend.deleteAssistant(a.id);
  await rejects(backend.getMessages(c.id), 'not_found');
  await rejects(backend.getListing(a.id), 'not_found');
  assert.deepEqual(await backend.listAssistants(), []);
  assert.ok(make());
});

test('deleting the account removes everything the person owns', async () => {
  const { make, backend } = setup();
  await signUp(backend, 'ada');
  const a = await backend.createAssistant(config());
  await backend.publish(a.id, { category: 'Learning', creatorName: 'Ada', acknowledged: true });
  const c = await backend.createConversation(a.id);
  await backend.sendMessage(c.id, 'hello');
  await backend.deleteAccount();
  assert.equal(await backend.getSession(), null);
  assert.equal((await backend.listListings()).filter((l) => !l.sample).length, 0);
  await rejects(backend.signIn({ email: 'ada@example.com', password: 'correct horse' }), 'unauthenticated');
  const again = make();
  await signUp(again, 'ada');
  assert.deepEqual(await again.listAssistants(), [], 'a new account with the same email starts empty');
});

test('profile: the display name is validated and updated', async () => {
  const { backend } = setup();
  await signUp(backend, 'ada');
  await rejects(backend.updateProfile({ displayName: ' ' }), 'invalid');
  const u = await backend.updateProfile({ displayName: '  Ada   Lovelace ' });
  assert.equal(u.displayName, 'Ada Lovelace');
  assert.equal((await backend.getSession())?.user.displayName, 'Ada Lovelace');
});

test('session changes are announced to listeners', async () => {
  const { backend } = setup();
  const seen: Array<string | null> = [];
  const off = backend.onSessionChange((s) => seen.push(s?.user.email ?? null));
  await signUp(backend, 'ada');
  await backend.signOut();
  off();
  await backend.signIn({ email: 'ada@example.com', password: 'correct horse' });
  assert.deepEqual(seen, ['ada@example.com', null]);
});
