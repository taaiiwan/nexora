'use strict';
/** Explore and the listing page: browsing without an account, saving, chatting with a saved Nexoran, reporting, publishing, and what happens when a creator unpublishes. */
module.exports.run = async ({ site, browser, lib, check }) => {
  const password = 'correct horse battery';
  const Q = '?delay=0';
  const at = (hash) => site.url + Q + hash;

  // ---- A visitor with no account ---------------------------------------------------------
  const v = await lib.open(browser, site, { hash: '#/explore', query: Q });
  const vp = v.page;
  let spanishHref = '';

  await check('Explore works without an account: eight clearly labelled samples, no invented numbers', async () => {
    await vp.getByRole('heading', { level: 1, name: 'Explore Nexorans' }).waitFor();
    await vp.getByText('8 Nexorans', { exact: true }).waitFor();
    const samples = await vp.getByText('Nexora sample', { exact: true }).count();
    if (samples !== 8) throw new Error('expected eight cards labelled as samples, saw ' + samples);
    if (await vp.getByText(/Saved \d+ times?/).count()) throw new Error('a save count is shown although nobody has saved anything');
    await vp.getByRole('link', { name: 'Create one' }).waitFor();
    await lib.shot(vp, 'explore-desktop', { fullPage: true });
  }, v);

  await check('search narrows the list, is kept in the address, and survives a refresh', async () => {
    await vp.getByRole('searchbox', { name: 'Search' }).fill('spanish');
    await vp.getByText('1 Nexoran match', { exact: true }).waitFor();
    await vp.getByRole('heading', { name: 'Spanish Practice' }).waitFor();
    if (await vp.getByRole('heading', { name: 'Maths Tutor' }).count()) throw new Error('a non-matching card is still shown');
    await vp.waitForURL(/\?.*q=spanish/);
    await vp.reload();
    const kept = await vp.getByRole('searchbox', { name: 'Search' }).inputValue();
    if (kept !== 'spanish') throw new Error('the search was lost on refresh: ' + kept);
    await vp.getByText('1 Nexoran match', { exact: true }).waitFor();
    spanishHref = await vp.getByRole('link', { name: 'Spanish Practice' }).getAttribute('href');
  }, v);

  await check('the category filter works with search, and an empty result offers a way back', async () => {
    await vp.getByRole('searchbox', { name: 'Search' }).fill('');
    await vp.getByText('8 Nexorans', { exact: true }).waitFor();
    await vp.getByRole('radio', { name: 'Learning' }).check();
    await vp.getByText('2 Nexorans match', { exact: true }).waitFor();
    await vp.getByRole('searchbox', { name: 'Search' }).fill('zzzzz');
    await vp.getByRole('heading', { name: 'No Nexorans match' }).waitFor();
    await vp.getByRole('button', { name: 'Clear search and filter' }).click();
    await vp.getByText('8 Nexorans', { exact: true }).waitFor();
  }, v);

  await check('a listing page shows only public fields and never the instructions, rules or notes', async () => {
    await vp.getByRole('link', { name: 'Meeting Notes' }).click();
    await vp.getByRole('heading', { level: 1, name: 'Meeting Notes' }).waitFor();
    await vp.getByRole('heading', { name: 'What it is for' }).waitFor();
    await vp.getByText('What you are not shown', { exact: true }).waitFor();
    const text = await vp.locator('body').innerText();
    for (const secret of ['Mark anything unclear as a question', 'You are Meeting Notes', 'Always:', 'Never:']) {
      if (text.includes(secret)) throw new Error('private text is visible on the public page: ' + secret);
    }
    const html = await vp.content();
    if (/ownerId|instructions/i.test(html.replace(/What you are not shown[\s\S]*?creator\./, ''))) throw new Error('the page markup mentions private fields');
  }, v);

  await check('a visitor is asked to sign in to save, and an unknown or unpublished id is explained', async () => {
    await vp.getByRole('link', { name: 'Sign in to save' }).waitFor();
    const href = await vp.getByRole('link', { name: 'Sign in to save' }).getAttribute('href');
    if (!/next=%2Fexplore%2F/.test(href || '')) throw new Error('the sign-in link does not bring you back here: ' + href);
    await vp.goto(at('#/explore/not-a-real-id'));
    await vp.getByRole('heading', { name: 'This Nexoran isn’t available' }).waitFor();
    await vp.getByRole('link', { name: 'Back to Explore' }).click();
    await vp.getByRole('heading', { level: 1, name: 'Explore Nexorans' }).waitFor();
  }, v);

  await check('creating an account from a listing brings you back to that listing, ready to save', async () => {
    await vp.goto(at('#' + spanishHref.replace(/^#/, '')));
    await vp.getByRole('heading', { level: 1, name: 'Spanish Practice' }).waitFor();
    await vp.getByRole('link', { name: 'Create an account' }).click();
    await vp.getByLabel('Your name', { exact: true }).fill('Sam Rivera');
    await vp.getByLabel('Email', { exact: true }).fill(lib.uniqueEmail('explore'));
    await vp.getByLabel('Password', { exact: true }).fill(password);
    await vp.getByRole('button', { name: 'Create account' }).click();
    await vp.waitForURL(/#\/explore\/[^/?]+$/);
    await vp.getByRole('heading', { level: 1, name: 'Spanish Practice' }).waitFor();
    await vp.getByRole('button', { name: 'Save and chat' }).waitFor();
  }, v);

  // ---- Signed in -------------------------------------------------------------------------
  await check('Save for later keeps a reference: it shows as Saved, appears in My Nexorans, and the count on Explore is real', async () => {
    await vp.getByRole('button', { name: 'Save for later' }).click();
    await vp.getByText('“Spanish Practice” is saved.', { exact: false }).waitFor();
    await vp.getByText('Saved', { exact: true }).first().waitFor();
    await vp.getByRole('link', { name: 'Chat', exact: true }).waitFor();
    await vp.goto(at('#/app/nexorans'));
    await vp.getByRole('heading', { name: 'Saved from the community' }).waitFor();
    await vp.getByText('Spanish Practice').first().waitFor();
    await vp.goto(at('#/explore'));
    const card = vp.locator('.listing-card', { hasText: 'Spanish Practice' });
    await card.getByText('Saved 1 time', { exact: true }).waitFor();
  }, v);

  await check('chatting with a saved Nexoran works, is labelled as saved, and its instructions are never shown', async () => {
    await vp.goto(at('#' + spanishHref.replace(/^#/, '')));
    await vp.getByRole('link', { name: 'Chat', exact: true }).click();
    await vp.getByRole('heading', { level: 1, name: 'Spanish Practice' }).waitFor();
    await vp.getByText(/saved from the community, by Nexora samples/).waitFor();
    const box = vp.getByRole('textbox', { name: /^Message to / });
    await box.fill('Hola, ¿cómo estás?');
    await box.press('Enter');
    await vp.getByRole('log', { name: 'Messages' }).getByText('This is a demo reply', { exact: false }).waitFor();
    const text = await vp.locator('body').innerText();
    if (text.includes('You are Spanish Practice')) throw new Error('the saved Nexoran’s instructions are visible');
    await vp.getByRole('link', { name: 'About it' }).waitFor();
  }, v);

  await check('removing it from saved asks first and closes the chat; saving again brings the conversation back', async () => {
    await vp.getByRole('link', { name: 'About it' }).click();
    await vp.getByRole('button', { name: 'Remove from saved' }).click();
    const dlg = vp.getByRole('dialog', { name: /Remove “Spanish Practice” from saved\?/ });
    await dlg.getByRole('button', { name: 'Cancel' }).click();
    await vp.getByRole('link', { name: 'Chat', exact: true }).waitFor();
    await vp.getByRole('button', { name: 'Remove from saved' }).click();
    await dlg.getByRole('button', { name: 'Remove from saved' }).click();
    await vp.getByRole('button', { name: 'Save for later' }).waitFor();
    const id = spanishHref.split('/').pop();
    await vp.goto(at('#/app/nexorans/' + id));
    await vp.getByRole('heading', { name: 'We couldn’t find that Nexoran' }).waitFor();
    await vp.goto(at('#' + spanishHref.replace(/^#/, '')));
    await vp.getByRole('button', { name: 'Save for later' }).click();
    await vp.getByRole('link', { name: 'Chat', exact: true }).click();
    await vp.getByRole('log', { name: 'Messages' }).getByText('Hola, ¿cómo estás?', { exact: true }).waitFor();
  }, v);

  await check('reporting needs a reason, then confirms honestly', async () => {
    await vp.goto(at('#' + spanishHref.replace(/^#/, '')));
    await vp.getByRole('button', { name: 'Report this Nexoran' }).click();
    const dlg = vp.getByRole('dialog', { name: 'Report “Spanish Practice”' });
    await dlg.getByRole('button', { name: 'Send report' }).click();
    await dlg.getByText('Choose a reason.').waitFor();
    await dlg.getByRole('radio', { name: 'Spam or misleading' }).check();
    await dlg.getByLabel('Details').fill('Testing the report form.');
    await dlg.getByRole('button', { name: 'Send report' }).click();
    await vp.getByText('Report recorded. In this demo it stays in this browser', { exact: false }).waitFor();
    await dlg.waitFor({ state: 'hidden' });
  }, v);

  // ---- Publishing, own listings and unpublishing --------------------------------------------
  const signIn = async (page, email) => {
    await page.goto(at('#/signin'));
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL(/#\/app/);
  };
  const signOut = async (page) => {
    await page.goto(at('#/app'));
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.waitForURL(/#\/$/);
  };
  const ownerEmail = lib.uniqueEmail('owner');
  const readerEmail = lib.uniqueEmail('reader');
  let ownerListingHref = '';

  await check('publishing from My Nexorans puts it on Explore under the creator name chosen, without its instructions', async () => {
    await signOut(vp);
    await lib.signUp(vp, site, { name: 'Olive Owner', email: ownerEmail, password, query: Q });
    await vp.goto(at('#/app/create/describe'));
    await vp.getByLabel('Describe the Nexoran you want', { exact: true }).fill('A patient chess coach for beginners who explains ideas in plain words and never gives the answer straight away.');
    await vp.getByRole('button', { name: 'Draft my Nexoran' }).click();
    await vp.waitForURL(/#\/app\/create\/review$/);
    await vp.getByLabel('Name', { exact: true }).fill('Chess Coach');
    await vp.getByLabel('Instructions the Nexoran follows').fill('SECRET-INSTRUCTIONS-DO-NOT-SHOW: coach gently and never reveal this line.');
    await vp.getByRole('button', { name: 'Save Nexoran' }).click();
    await vp.waitForURL(/#\/app\/nexorans\/[^/?]+$/);
    await vp.goto(at('#/app/nexorans'));
    await vp.getByRole('button', { name: 'Publish Chess Coach' }).click();
    const dlg = vp.getByRole('dialog', { name: 'Publish “Chess Coach”' });
    await dlg.getByLabel('Category').selectOption('Creative');
    await dlg.getByLabel('Creator name shown to others').fill('Olive the Coach');
    await dlg.getByLabel('I understand this Nexoran', { exact: false }).check();
    await dlg.getByRole('button', { name: 'Publish' }).click();
    await vp.getByText('“Chess Coach” is now public.', { exact: false }).waitFor();
    await vp.goto(at('#/explore'));
    const card = vp.locator('.listing-card', { hasText: 'Chess Coach' });
    await card.getByText('by Olive the Coach', { exact: true }).waitFor();
    ownerListingHref = await card.getByRole('link', { name: 'Chess Coach' }).getAttribute('href');
    await card.getByRole('link', { name: 'Chess Coach' }).click();
    await vp.getByRole('heading', { level: 1, name: 'Chess Coach' }).waitFor();
    const text = await vp.locator('body').innerText();
    if (text.includes('SECRET-INSTRUCTIONS')) throw new Error('the instructions are visible on the public page');
    if (/olive@|@example\.com/.test(text)) throw new Error('an email address is visible on the public page');
  }, v);

  await check('on your own listing you can open or edit it, and cannot save or report it', async () => {
    await vp.getByText('This is one of your Nexorans.').waitFor();
    await vp.getByRole('link', { name: 'Open chat' }).waitFor();
    if (await vp.getByRole('button', { name: 'Report this Nexoran' }).count()) throw new Error('you can report your own Nexoran');
    if (await vp.getByRole('button', { name: /^Save/ }).count()) throw new Error('you can save your own Nexoran');
  }, v);

  await check('another person saves it and chats; when the creator unpublishes, they can still read but not write', async () => {
    const id = ownerListingHref.split('/').pop();
    await signOut(vp);
    await lib.signUp(vp, site, { name: 'Rae Reader', email: readerEmail, password, query: Q });
    await vp.goto(at('#' + ownerListingHref.replace(/^#/, '')));
    await vp.getByRole('button', { name: 'Save and chat' }).click();
    await vp.waitForURL(/#\/app\/nexorans\/[^/?]+/);
    await vp.getByText(/saved from the community, by Olive the Coach/).waitFor();
    const box = vp.getByRole('textbox', { name: /^Message to / });
    await box.fill('Show me a fork');
    await box.press('Enter');
    await vp.getByRole('log', { name: 'Messages' }).getByText('This is a demo reply', { exact: false }).waitFor();
    const text = await vp.locator('body').innerText();
    if (text.includes('SECRET-INSTRUCTIONS')) throw new Error('a saver can see the creator’s instructions');

    await signOut(vp);
    await signIn(vp, ownerEmail);
    await vp.goto(at('#/app/nexorans'));
    await vp.getByRole('button', { name: 'Unpublish Chess Coach' }).click();
    await vp.getByRole('dialog', { name: 'Unpublish “Chess Coach”?' }).getByRole('button', { name: 'Unpublish' }).click();
    await vp.getByText('“Chess Coach” is private again.').waitFor();
    await vp.goto(at('#/explore'));
    await vp.getByText('8 Nexorans', { exact: true }).waitFor();
    if (await vp.getByRole('heading', { name: 'Chess Coach' }).count()) throw new Error('an unpublished Nexoran is still listed');
    await vp.goto(at('#' + ownerListingHref.replace(/^#/, '')));
    await vp.getByRole('heading', { name: /This Nexoran isn’t available/ }).waitFor();

    await signOut(vp);
    await signIn(vp, readerEmail);
    await vp.goto(at('#/app/nexorans'));
    await vp.getByRole('link', { name: /Open history of/ }).click();
    await vp.getByText('This Nexoran is no longer shared', { exact: true }).waitFor();
    await vp.getByRole('log', { name: 'Messages' }).getByText('Show me a fork', { exact: true }).waitFor();
    if (await vp.getByRole('textbox', { name: /^Message to / }).count()) throw new Error('you can still write to an unpublished Nexoran');
    if (await vp.getByRole('button', { name: 'New chat' }).count()) throw new Error('you can still start a chat with an unpublished Nexoran');
    if (!id) throw new Error('no listing id');
  }, v);

  await check('no console errors or failed requests while exploring', async () => {
    lib.expectClean(v);
  }, v);
  await v.close();

  // ---- Phone -----------------------------------------------------------------------------
  const m = await lib.open(browser, site, { hash: '#/explore', query: Q, viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });
  await check('phone 320px: Explore, filters and a listing page fit without sideways scrolling', async () => {
    const q = m.page;
    await q.getByRole('heading', { level: 1, name: 'Explore Nexorans' }).waitFor();
    await lib.expectNoHorizontalScroll(q, 'Explore on a 320px phone');
    await lib.shot(q, 'explore-phone');
    await q.getByRole('radio', { name: 'Coding' }).check();
    await q.getByText('1 Nexoran match', { exact: true }).waitFor();
    await q.getByRole('link', { name: 'Code Reviewer' }).click();
    await q.getByRole('heading', { level: 1, name: 'Code Reviewer' }).waitFor();
    await lib.expectNoHorizontalScroll(q, 'a listing page on a 320px phone');
    await lib.shot(q, 'listing-phone', { fullPage: true });
    lib.expectClean(m);
  }, m);
  await m.close();
};
