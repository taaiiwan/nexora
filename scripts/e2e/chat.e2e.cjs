'use strict';
/** Chatting with your own Nexorans: sending, replies, errors, history, rename/delete, privacy, limits and the phone layout. */
module.exports.run = async ({ site, browser, lib, check }) => {
  const password = 'correct horse battery';
  const DESCRIPTION = 'A patient chess coach for beginners who explains ideas in plain words and never gives the answer straight away.';

  async function makeNexoran(p, name, query = '') {
    await p.goto(site.url + query + '#/app/create/describe');
    await p.getByLabel('Describe the Nexoran you want', { exact: true }).fill(DESCRIPTION);
    await p.getByRole('button', { name: 'Draft my Nexoran' }).click();
    await p.waitForURL(/#\/app\/create\/review$/);
    await p.getByLabel('Name', { exact: true }).fill(name);
    await p.getByRole('button', { name: 'Save Nexoran' }).click();
    await p.waitForURL(/#\/app\/nexorans\/[^/?]+$/);
    return p.url();
  }

  const s = await lib.open(browser, site, { hash: '#/', query: '?delay=150' });
  await lib.signUp(s.page, site, { name: 'Sam Rivera', email: lib.uniqueEmail('chat'), password, query: '?delay=150' });
  const p = s.page;
  const composer = () => p.getByRole('textbox', { name: /^Message to / });
  const log = () => p.getByRole('log', { name: 'Messages' });
  const side = () => p.getByRole('navigation', { name: 'Conversations' });
  const send = (text) => composer().fill(text).then(() => composer().press('Enter'));
  let chatUrl = '';

  await check('a new Nexoran opens an empty chat with a clear first step and a labelled message box', async () => {
    chatUrl = await makeNexoran(p, 'Chess Coach', '?delay=150');
    await p.getByRole('heading', { level: 1, name: 'Chess Coach' }).waitFor();
    await p.getByRole('heading', { name: 'Say hello to Chess Coach' }).waitFor();
    await side().getByText('No conversations yet', { exact: false }).waitFor();
    await composer().waitFor();
    await p.getByText('Demo replies are written from templates, not by an AI model.', { exact: false }).waitFor();
    await lib.shot(p, 'chat-empty-desktop');
  }, s);

  await check('an empty message is refused with a message and focus stays in the box', async () => {
    await p.getByRole('button', { name: 'Send', exact: true }).click();
    await p.getByText('Write a message first.').waitFor();
    try {
      await p.waitForFunction(() => document.activeElement && document.activeElement.tagName === 'TEXTAREA', null, { timeout: 3000 });
    } catch {
      throw new Error('focus should stay in the message box, got ' + (await p.evaluate(() => document.activeElement && document.activeElement.tagName)));
    }
  }, s);

  await check('Enter sends; the message shows at once, then a reply labelled "Demo reply"; the chat gets its own URL and a title', async () => {
    await send('How do I stop losing my queen so early?');
    await log().getByText('How do I stop losing my queen so early?').waitFor();
    await log().getByText('This is a demo reply', { exact: false }).waitFor();
    await log().getByText('Demo reply', { exact: true }).waitFor();
    await p.waitForURL(/#\/app\/nexorans\/[^/]+\?c=cnv_/);
    await side().getByRole('link', { name: /How do I stop losing my queen/ }).waitFor();
    const value = await composer().inputValue();
    if (value !== '') throw new Error('the box should be empty after sending, got: ' + value);
    await lib.shot(p, 'chat-thread-desktop');
  }, s);

  await check('Shift+Enter adds a line instead of sending, and line breaks survive in the thread', async () => {
    const before = await log().getByRole('article').count();
    await composer().fill('line one');
    await composer().press('Shift+Enter');
    await composer().pressSequentially('line two');
    const v = await composer().inputValue();
    if (v !== 'line one\nline two') throw new Error('expected a two-line draft, got: ' + JSON.stringify(v));
    if ((await log().getByRole('article').count()) !== before) throw new Error('Shift+Enter sent the message');
    await composer().press('Enter');
    await log().getByText('line two', { exact: false }).first().waitFor();
    await p.waitForFunction(() => document.querySelectorAll('[role="log"] article').length >= 4);
    const rendered = await log().getByRole('article', { name: 'You said' }).last().locator('.chat-msg__text').evaluate((el) => getComputedStyle(el).whiteSpace);
    if (!/pre/.test(rendered)) throw new Error('line breaks are not preserved: white-space is ' + rendered);
  }, s);

  await check('a provider error keeps your message, says what happened and offers Try again; a refresh still shows it', async () => {
    await send('/simulate-error please');
    await p.getByText('No reply yet.').waitFor();
    await p.getByText('This is how a provider error looks.', { exact: false }).waitFor();
    await log().getByText('/simulate-error please').waitFor();
    await p.getByRole('button', { name: 'Try again' }).click();
    await p.getByText('No reply yet.').waitFor();
    await p.reload();
    await log().getByText('/simulate-error please').waitFor();
    await p.getByText('No reply yet.').waitFor();
    await p.getByRole('button', { name: 'Try again' }).waitFor();
  }, s);

  await check('the conversation survives a reload with every message in order', async () => {
    const texts = await log().getByRole('article').locator('.chat-msg__text').allInnerTexts();
    if (texts.length < 5) throw new Error('expected at least five messages, got ' + texts.length);
    if (!/queen/.test(texts[0])) throw new Error('the first message should be the first one sent: ' + texts[0]);
    if (!/simulate-error/.test(texts[texts.length - 1])) throw new Error('the last message should be the latest one sent');
  }, s);

  await check('New chat starts a second conversation; the list shows both, newest first, and switching shows each one’s own messages', async () => {
    await side().getByRole('button', { name: 'New chat' }).click();
    await p.waitForURL(/\?c=new$/);
    await p.getByRole('heading', { name: 'Say hello to Chess Coach' }).waitFor();
    await send('Teach me the Italian opening');
    await log().getByText('This is a demo reply', { exact: false }).waitFor();
    const items = await side().getByRole('link').allInnerTexts();
    if (items.length !== 2) throw new Error('expected two conversations, got ' + items.length);
    if (!/Italian opening/.test(items[0])) throw new Error('the newest conversation should be first: ' + items[0]);
    await side().getByRole('link', { name: /stop losing my queen/ }).click();
    await log().getByText('How do I stop losing my queen so early?', { exact: true }).waitFor();
    if (await log().getByText('Teach me the Italian opening', { exact: true }).count()) throw new Error('messages from the other conversation are showing');
    const current = await side().getByRole('link', { name: /stop losing my queen/ }).getAttribute('aria-current');
    if (current !== 'true') throw new Error('the open conversation is not marked current');
  }, s);

  await check('rename: an empty title is refused, a new one replaces it in the bar and the list', async () => {
    await p.getByRole('button', { name: /^Rename/ }).click();
    const dlg = p.getByRole('dialog', { name: 'Rename conversation' });
    await dlg.getByLabel('Title').fill('');
    await dlg.getByRole('button', { name: 'Save' }).click();
    await dlg.getByText('Give the conversation a title.').waitFor();
    await dlg.getByLabel('Title').fill('Queen safety');
    await dlg.getByRole('button', { name: 'Save' }).click();
    await p.getByText('Conversation renamed.').waitFor();
    await side().getByRole('link', { name: /Queen safety/ }).waitFor();
    await p.getByRole('heading', { level: 2, name: 'Queen safety' }).waitFor();
  }, s);

  await check('delete: asks first, removes only that conversation, then moves to the other; deleting the last returns to an empty chat', async () => {
    await p.getByRole('button', { name: /^Delete “Queen safety”/ }).click();
    const dlg = p.getByRole('dialog', { name: 'Delete this conversation?' });
    await dlg.getByRole('button', { name: 'Cancel' }).click();
    if ((await side().getByRole('link').count()) !== 2) throw new Error('cancelling deleted something');
    await p.getByRole('button', { name: /^Delete “Queen safety”/ }).click();
    await dlg.getByRole('button', { name: 'Delete conversation' }).click();
    await p.getByText('Conversation deleted.').waitFor();
    await p.waitForFunction(() => document.querySelectorAll('nav[aria-label="Conversations"] ul a').length === 1);
    await log().getByText('Teach me the Italian opening', { exact: true }).waitFor();
    await p.getByRole('button', { name: /^Delete “/ }).click();
    await dlg.getByRole('button', { name: 'Delete conversation' }).click();
    await p.getByRole('heading', { name: 'Say hello to Chess Coach' }).waitFor();
    await side().getByText('No conversations yet', { exact: false }).waitFor();
  }, s);

  await check('unknown Nexoran and unknown conversation ids show clear not-found messages', async () => {
    await p.goto(site.url + '#/app/nexorans/nope');
    await p.getByRole('heading', { name: 'We couldn’t find that Nexoran' }).waitFor();
    await p.goto(chatUrl + '?c=cnv_missing');
    await p.getByRole('heading', { name: 'We couldn’t find that conversation' }).waitFor();
    await p.getByRole('button', { name: 'Start a new chat' }).click();
    await p.getByRole('heading', { name: 'Say hello to Chess Coach' }).waitFor();
  }, s);

  await check('another person cannot open this Nexoran’s chat: it behaves exactly like a missing one', async () => {
    await send('A private question about my opening repertoire');
    await log().getByText('This is a demo reply', { exact: false }).waitFor();
    const mine = p.url();
    await p.getByRole('button', { name: 'Sign out' }).click();
    await p.waitForURL(/#\/$/);
    await lib.signUp(p, site, { name: 'Alex Morgan', email: lib.uniqueEmail('other'), password, query: '?delay=150' });
    await p.goto(mine);
    await p.getByRole('heading', { name: 'We couldn’t find that Nexoran' }).waitFor();
    if (await p.getByText('A private question').count()) throw new Error('another person’s message is visible');
  }, s);

  await check('no console errors or failed requests through the chat journey', async () => {
    lib.expectClean(s);
  }, s);

  // ---- Limits: 20 messages a minute -----------------------------------------------------
  const r = await lib.open(browser, site, { hash: '#/', query: '?delay=0' });
  await lib.signUp(r.page, site, { name: 'Rate Tester', email: lib.uniqueEmail('rate'), password, query: '?delay=0' });
  await check('rate limit: after ten exchanges in a minute the next message is refused, not stored, and the text comes back', async () => {
    const q = r.page;
    await makeNexoran(q, 'Quick Replier', '?delay=0');
    const box = q.getByRole('textbox', { name: /^Message to / });
    const lg = q.getByRole('log', { name: 'Messages' });
    // The limit counts each message and its reply (20 in a minute), so ten exchanges fit.
    for (let i = 1; i <= 10; i++) {
      await box.fill(`message ${i}`);
      await box.press('Enter');
      await q.waitForFunction((n) => document.querySelectorAll('[role="log"] article').length >= n * 2, i);
    }
    await box.fill('message 11');
    await box.press('Enter');
    await q.getByText(/You’re sending messages quickly\. Try again in \d+ seconds?\./).waitFor();
    const back = await box.inputValue();
    if (back !== 'message 11') throw new Error('the refused text should be back in the box, got: ' + back);
    if (await lg.getByText('message 11', { exact: true }).count()) throw new Error('a refused message was stored');
  }, r);
  await r.close();

  // ---- Stop a slow reply ---------------------------------------------------------------
  const w = await lib.open(browser, site, { hash: '#/', query: '?delay=6000' });
  await lib.signUp(w.page, site, { name: 'Slow Tester', email: lib.uniqueEmail('slow'), password, query: '?delay=6000' });
  await check('a slow reply shows progress and can be stopped; the message stays with a way to retry', async () => {
    const q = w.page;
    await makeNexoran(q, 'Slow Thinker', '?delay=6000');
    const box = q.getByRole('textbox', { name: /^Message to / });
    await box.fill('Take your time');
    await box.press('Enter');
    await q.getByText('Slow Thinker is replying…').waitFor();
    await q.getByRole('button', { name: 'Stop' }).click();
    await q.getByText('You stopped the reply. Your message is saved.').waitFor();
    await q.getByRole('log', { name: 'Messages' }).getByText('Take your time').waitFor();
    await q.getByRole('button', { name: 'Try again' }).waitFor();
  }, w);
  await w.close();

  // ---- No provider connected -----------------------------------------------------------
  const n = await lib.open(browser, site, { hash: '#/', query: '?provider=none' });
  await lib.signUp(n.page, site, { name: 'Nina Park', email: lib.uniqueEmail('none'), password, query: '?provider=none' });
  await check('with no provider connected the chat says so plainly and offers no box that pretends to work', async () => {
    const q = n.page;
    await makeNexoran(q, 'Silent Helper', '?provider=none');
    await q.getByText('No AI provider is connected', { exact: true }).waitFor();
    await q.getByText('Real replies need a model provider', { exact: false }).waitFor();
    if (await q.getByRole('textbox', { name: /^Message to / }).count()) throw new Error('a message box is shown although nothing can reply');
    if (await q.getByText('This is a demo reply').count()) throw new Error('a fabricated reply is shown');
  }, n);
  await n.close();

  // ---- Phone ---------------------------------------------------------------------------
  const m = await lib.open(browser, site, { hash: '#/', query: '?delay=0', viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });
  await lib.signUp(m.page, site, { name: 'Pip Phone', email: lib.uniqueEmail('phone'), password, query: '?delay=0' });
  await check('phone 320px: header, thread and composer fit; the conversation list opens over the thread and closes on choosing one', async () => {
    const q = m.page;
    await makeNexoran(q, 'Pocket Coach', '?delay=0');
    const box = q.getByRole('textbox', { name: /^Message to / });
    await box.fill('A fairly long message to check that wrapping works properly on a very small screen without causing any sideways scrolling at all');
    await box.press('Enter');
    await q.getByRole('log', { name: 'Messages' }).getByText('This is a demo reply', { exact: false }).waitFor();
    await lib.expectNoHorizontalScroll(q, 'chat on a 320px phone');
    const edge = await box.evaluate((el) => { const r = el.getBoundingClientRect(); return { bottom: r.bottom, right: r.right, h: window.innerHeight, w: window.innerWidth }; });
    if (edge.bottom > edge.h + 1 || edge.right > edge.w + 1) throw new Error('the message box is outside the window: ' + JSON.stringify(edge));
    const nav = q.getByRole('navigation', { name: 'Conversations' });
    if (await nav.isVisible()) throw new Error('the conversation list should be closed on a phone');
    await q.getByRole('button', { name: /^Conversations \(1\)/ }).click();
    await nav.waitFor();
    await lib.expectNoHorizontalScroll(q, 'the conversation list on a 320px phone');
    await lib.shot(q, 'chat-list-phone');
    await nav.getByRole('link', { name: /A fairly long message/ }).click();
    await q.getByRole('log', { name: 'Messages' }).waitFor();
    if (await nav.isVisible()) throw new Error('the list should close after choosing a conversation');
    await lib.shot(q, 'chat-thread-phone');
    lib.expectClean(m);
  }, m);
  await m.close();
  await s.close();
};
