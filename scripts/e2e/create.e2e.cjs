'use strict';
/** Creating Nexorans (guided and written), the shared review screen, and managing them in My Nexorans. */
module.exports.run = async ({ site, browser, lib, check }) => {
  const password = 'correct horse battery';
  const s = await lib.open(browser, site, { hash: '#/' });
  await lib.signUp(s.page, site, { name: 'Sam Rivera', email: lib.uniqueEmail('create'), password });
  const p = s.page;
  const go = (hash) => p.goto(site.url + hash);

  await check('the create hub offers both routes and explains the draft is not made by an AI model', async () => {
    await go('#/app/create');
    await p.getByRole('heading', { level: 1, name: 'Create a Nexoran' }).waitFor();
    await p.getByRole('link', { name: 'Start the questions' }).waitFor();
    await p.getByRole('link', { name: 'Write a description' }).waitFor();
    await p.getByText('Drafted from templates, not by an AI model.', { exact: false }).first().waitFor();
  }, s);

  await check('guided: an empty first step is refused with a message and focus on the field', async () => {
    await p.getByRole('link', { name: 'Start the questions' }).click();
    await p.getByText('Step 1 of 6').waitFor();
    await p.getByRole('button', { name: 'Next' }).click();
    await p.getByText('Say what it should help with, in a sentence or two.').waitFor();
    try {
      await p.waitForFunction(() => document.activeElement && document.activeElement.tagName === 'TEXTAREA', null, { timeout: 3000 });
    } catch {
      throw new Error('focus should be on the invalid field, got ' + (await p.evaluate(() => document.activeElement && document.activeElement.tagName)));
    }
  }, s);

  await check('guided: Next moves focus to the new question and the progress bar follows', async () => {
    await p.getByLabel('What it helps with', { exact: true }).fill('Help students revise GCSE algebra step by step');
    await p.getByRole('button', { name: 'Next' }).click();
    await p.getByText('Step 2 of 6').waitFor();
    try {
      await p.waitForFunction(() => /Who will use it/.test((document.activeElement && document.activeElement.textContent) || ''), null, { timeout: 3000 });
    } catch {
      throw new Error('focus should be on the question heading, got: ' + (await p.evaluate(() => document.activeElement && document.activeElement.textContent)));
    }
    const now = await p.getByRole('progressbar').getAttribute('aria-valuenow');
    if (now !== '2') throw new Error('progress should be 2, got ' + now);
  }, s);

  await check('guided: going back keeps the answer, and a refresh keeps the step and answers', async () => {
    await p.getByRole('textbox', { name: /^Who it is for/ }).fill('Year 10 students');
    await p.getByRole('button', { name: 'Back' }).click();
    const kept = await p.getByLabel('What it helps with', { exact: true }).inputValue();
    if (!/algebra/.test(kept)) throw new Error('step 1 answer was lost going back: ' + kept);
    await p.getByRole('button', { name: 'Next' }).click();
    await p.reload();
    await p.getByText('Step 2 of 6').waitFor();
    const aud = await p.getByRole('textbox', { name: /^Who it is for/ }).inputValue();
    if (aud !== 'Year 10 students') throw new Error('step 2 answer was lost on refresh: ' + aud);
  }, s);

  await check('guided: topics become tags, at most three tones can be chosen, the rest are optional', async () => {
    await p.getByRole('button', { name: 'Next' }).click(); // 3
    await p.getByLabel('Topics it is strong in').fill('Algebra, fractions, exam technique');
    await p.getByRole('list', { name: 'Topics so far' }).getByText('fractions').waitFor();
    await p.getByRole('button', { name: 'Next' }).click(); // 4
    await p.getByText('Step 4 of 6').waitFor();
    await p.getByRole('checkbox', { name: /Calm/ }).check();
    await p.getByRole('checkbox', { name: /Encouraging/ }).check();
    // Friendly is pre-selected: Calm + Encouraging makes three, so a fourth must not stick.
    await p.getByRole('checkbox', { name: /Direct/ }).check({ force: true }).catch(() => {});
    const checked = await p.getByRole('checkbox', { checked: true }).count();
    if (checked > 3) throw new Error('more than three tones are selected: ' + checked);
    await p.getByRole('radio', { name: /Structured/ }).check();
    await p.getByRole('button', { name: 'Next' }).click(); // 5
    await p.getByText('Step 5 of 6').waitFor();
    await p.getByLabel('What it should never do').fill('Never just give the final answer');
    await p.getByRole('button', { name: 'Next' }).click(); // 6
    await p.getByText('Step 6 of 6').waitFor();
  }, s);

  await check('guided: the name step offers ideas, enforces the length, and leads to the review screen', async () => {
    await p.getByRole('button', { name: 'Review your Nexoran' }).click();
    await p.getByText(/The name must be 2–\d+ characters\./).waitFor();
    const idea = p.getByRole('group', { name: 'Name ideas' }).getByRole('button').first();
    await idea.click();
    await p.getByRole('button', { name: 'Review your Nexoran' }).click();
    await p.waitForURL(/#\/app\/create\/review$/);
    await p.getByRole('heading', { level: 1, name: 'Review your Nexoran' }).waitFor();
    await p.getByText('Drafted from your answers.').waitFor();
  }, s);

  await check('review: the draft is complete and reflects the answers; instructions are private and editable', async () => {
    const role = await p.getByLabel('Role', { exact: true }).inputValue();
    if (!/algebra/i.test(role) || /\bstep\b/i.test(role)) throw new Error('the drafted role should be about algebra, got: ' + role);
    const name = await p.getByLabel('Name', { exact: true }).inputValue();
    if (/step/i.test(name)) throw new Error('the suggested name is built from filler words: ' + name);
    const instr = await p.getByLabel('Instructions the Nexoran follows').inputValue();
    if (!/algebra/i.test(instr)) throw new Error('instructions do not mention the purpose');
    if (!/Never: Never just give the final answer/.test(instr)) throw new Error('the avoid rule is missing from the instructions');
    await p.getByText('Instructions are private, even if you publish.', { exact: false }).waitFor();
    await lib.shot(p, 'review-desktop', { fullPage: true });
  }, s);

  await check('review: clearing the name blocks saving, marks the field and puts focus on it', async () => {
    await p.getByLabel('Name', { exact: true }).fill('');
    await p.getByRole('button', { name: 'Save Nexoran' }).click();
    await p.getByText('One thing needs fixing before you can save').waitFor();
    // Focus moves after the next frame, so wait for it rather than reading it at once.
    try {
      await p.waitForFunction(() => document.activeElement && document.activeElement.getAttribute('aria-invalid') === 'true', null, { timeout: 3000 });
    } catch {
      throw new Error('focus is not on the invalid field');
    }
    await p.getByLabel('Name', { exact: true }).fill('Algebra Guide');
  }, s);

  await check('review: hand-edited instructions are protected by a confirmation before a rebuild', async () => {
    const box = p.getByLabel('Instructions the Nexoran follows');
    await box.fill('My own instructions, written by hand, that are long enough to be valid.');
    await p.getByRole('button', { name: 'Rebuild from my answers' }).click();
    const dlg = p.getByRole('dialog', { name: 'Replace the instructions?' });
    await dlg.waitFor();
    await dlg.getByRole('button', { name: 'Cancel' }).click();
    if (!(await box.inputValue()).startsWith('My own instructions')) throw new Error('cancelling replaced the text');
    await p.getByRole('button', { name: 'Rebuild from my answers' }).click();
    await dlg.getByRole('button', { name: 'Rebuild and replace' }).click();
    try {
      await p.waitForFunction(() => /^You are Algebra Guide/.test(document.querySelector('textarea[id][rows="12"]')?.value || ''), null, { timeout: 3000 });
    } catch {
      throw new Error('rebuild did not rewrite the instructions');
    }
  }, s);

  let firstUrl = '';
  await check('review: saving creates a private Nexoran and opens it', async () => {
    await p.getByRole('button', { name: 'Save Nexoran' }).click();
    await p.waitForURL(/#\/app\/nexorans\/[^/]+$/);
    firstUrl = p.url();
    await p.getByText('“Algebra Guide” was saved.').waitFor();
    // The drafts are gone once saved.
    await go('#/app/create/review');
    await p.getByRole('heading', { name: 'There is nothing to review yet' }).waitFor();
  }, s);

  await check('describe: too little text is refused; an example fills the box; the draft appears on the same review screen', async () => {
    await go('#/app/create/describe');
    await p.getByLabel('Describe the Nexoran you want', { exact: true }).fill('too short');
    await p.getByRole('button', { name: 'Draft my Nexoran' }).click();
    await p.getByText('Write a little more', { exact: false }).waitFor();
    await p.getByRole('button', { name: 'Meeting notes' }).click();
    const text = await p.getByLabel('Describe the Nexoran you want', { exact: true }).inputValue();
    if (!/meeting notes/i.test(text)) throw new Error('the example did not fill the box');
    await p.getByRole('button', { name: 'Draft my Nexoran' }).click();
    await p.waitForURL(/#\/app\/create\/review$/);
    await p.getByText('Drafted from your description.').waitFor();
    const name = await p.getByLabel('Name', { exact: true }).inputValue();
    if (!name) throw new Error('no name was drafted');
  }, s);

  await check('describe: Back from review returns with the text still there', async () => {
    await p.getByRole('link', { name: 'Back to my description' }).click();
    const text = await p.getByLabel('Describe the Nexoran you want', { exact: true }).inputValue();
    if (!/meeting notes/i.test(text)) throw new Error('the description was lost');
    await p.getByRole('button', { name: 'Draft my Nexoran' }).click();
    await p.getByRole('button', { name: 'Save Nexoran' }).click();
    await p.waitForURL(/#\/app\/nexorans\/[^/]+$/);
  }, s);

  await check('My Nexorans lists both, newest first, private by default; search appears from four', async () => {
    await go('#/app/nexorans');
    await p.getByRole('heading', { level: 3 }).first().waitFor();
    const names = await p.locator('.mynx-card:not(.mynx-card--saved) .mynx-card__name').allTextContents();
    if (names.length !== 2) throw new Error('expected 2 Nexorans, saw ' + names.length);
    if ((await p.getByText('Private', { exact: true }).count()) !== 2) throw new Error('both should be private');
    if (await p.getByLabel('Search your Nexorans').count()) throw new Error('search should not show for two Nexorans');
    for (const t of ['A friendly home-cooking helper for busy parents who want quick dinners from whatever they have.', 'A calm chess coach for beginners who want to understand openings and basic tactics.']) {
      await go('#/app/create/describe');
      await p.getByLabel('Describe the Nexoran you want', { exact: true }).fill(t);
      await p.getByRole('button', { name: 'Draft my Nexoran' }).click();
      await p.getByRole('button', { name: 'Save Nexoran' }).click();
      await p.waitForURL(/#\/app\/nexorans\/[^/]+$/);
    }
    await go('#/app/nexorans');
    await p.getByLabel('Search your Nexorans').waitFor();
    await p.getByLabel('Search your Nexorans').fill('chess');
    if ((await p.locator('.mynx-card:not(.mynx-card--saved)').count()) !== 1) throw new Error('search should leave exactly one');
    await p.getByLabel('Search your Nexorans').fill('zzzz');
    await p.getByRole('heading', { name: 'Nothing matches that search' }).waitFor();
    await p.getByRole('button', { name: 'Clear the search' }).click();
  }, s);

  await check('publishing: shows what is public and private, needs the box ticked, then marks it Public', async () => {
    const card = p.locator('.mynx-card', { hasText: 'Algebra Guide' });
    await card.getByRole('button', { name: 'Publish Algebra Guide' }).click();
    const dlg = p.getByRole('dialog', { name: 'Publish “Algebra Guide”' });
    await dlg.waitFor();
    await dlg.getByText('Stays private').waitFor();
    await dlg.getByText('Instructions, dos and don’ts', { exact: false }).waitFor();
    await dlg.getByRole('button', { name: 'Publish' }).click();
    await dlg.getByText('Choose a category so people can find it.').waitFor();
    await dlg.getByText('Tick the box to confirm you want this to be public.').waitFor();
    await dlg.getByLabel('Category').selectOption('Learning');
    await dlg.getByRole('button', { name: 'Publish' }).click();
    await dlg.getByText('Tick the box to confirm you want this to be public.').waitFor();
    if (await dlg.getByText('Choose a category so people can find it.').count()) throw new Error('the category error should clear once a category is chosen');
    await dlg.getByLabel('I understand this Nexoran', { exact: false }).check();
    await dlg.getByRole('button', { name: 'Publish' }).click();
    await p.getByText('“Algebra Guide” is now public.', { exact: false }).waitFor();
    await card.getByText('Public', { exact: true }).waitFor();
  }, s);

  await check('editing a public Nexoran warns that the public fields change straight away', async () => {
    await p.locator('.mynx-card', { hasText: 'Algebra Guide' }).getByRole('link', { name: 'Edit Algebra Guide' }).click();
    await p.getByRole('heading', { level: 1, name: 'Edit Algebra Guide' }).waitFor();
    await p.getByText('This Nexoran is public', { exact: true }).waitFor();
    await p.getByLabel('Role', { exact: true }).fill('Patient algebra tutor');
    await p.getByRole('button', { name: 'Save changes' }).click();
    await p.waitForURL(/#\/app\/nexorans\/[^/]+$/);
    await p.getByText('Changes to “Algebra Guide” were saved.').waitFor();
    await go('#/app/nexorans');
    await p.locator('.mynx-card', { hasText: 'Algebra Guide' }).getByText('Patient algebra tutor').waitFor();
  }, s);

  await check('unpublishing asks first and returns it to private', async () => {
    const card = p.locator('.mynx-card', { hasText: 'Algebra Guide' });
    await card.getByRole('button', { name: 'Unpublish Algebra Guide' }).click();
    await p.getByRole('dialog', { name: 'Unpublish “Algebra Guide”?' }).getByRole('button', { name: 'Unpublish' }).click();
    await p.getByText('“Algebra Guide” is private again.').waitFor();
    await card.getByText('Private', { exact: true }).waitFor();
  }, s);

  await check('deleting says what goes with it and removes only that Nexoran', async () => {
    const card = p.locator('.mynx-card', { hasText: 'chess coach' });
    const before = await p.locator('.mynx-card:not(.mynx-card--saved)').count();
    await card.getByRole('button', { name: /^Delete / }).click();
    const dlg = p.getByRole('dialog', { name: /^Delete “/ });
    await dlg.getByText('will be deleted with it', { exact: false }).waitFor();
    await dlg.getByRole('button', { name: 'Cancel' }).click();
    if ((await p.locator('.mynx-card:not(.mynx-card--saved)').count()) !== before) throw new Error('cancel deleted something');
    await card.getByRole('button', { name: /^Delete / }).click();
    await dlg.getByRole('button', { name: 'Delete Nexoran' }).click();
    await p.getByText('was deleted.', { exact: false }).waitFor();
    await p.waitForFunction((n) => document.querySelectorAll('.mynx-card:not(.mynx-card--saved)').length === n, before - 1);
  }, s);

  await check('an unknown Nexoran id on the edit route shows a clear not-found message', async () => {
    await go('#/app/nexorans/does-not-exist/edit');
    await p.getByText('We couldn’t find that Nexoran').waitFor();
    await p.getByRole('link', { name: 'Go to My Nexorans' }).waitFor();
  }, s);

  await check('no console errors or failed requests through the create journey', async () => lib.expectClean(s), s);
  await s.close();

  const phone = await lib.open(browser, site, { viewport: { width: 320, height: 700 }, hash: '#/' });
  await lib.signUp(phone.page, site, { name: 'Kim Ode', email: lib.uniqueEmail('createphone'), password });
  await check('phone: hub, each guided step, the review screen and its save bar fit 320px', async () => {
    const q = phone.page;
    await q.goto(site.url + '#/app/create');
    await lib.expectNoHorizontalScroll(q, 'create hub');
    await q.goto(site.url + '#/app/create/guided');
    await q.getByLabel('What it helps with', { exact: true }).fill('Plan simple weeknight dinners from what I have');
    for (let i = 1; i <= 5; i++) {
      await lib.expectNoHorizontalScroll(q, 'guided step ' + i);
      if (i === 4) await lib.shot(q, 'guided-step4-phone');
      await q.getByRole('button', { name: 'Next' }).click();
    }
    await q.getByLabel('Name', { exact: true }).fill('Dinner Helper');
    await q.getByRole('button', { name: 'Review your Nexoran' }).click();
    await q.getByRole('heading', { level: 1, name: 'Review your Nexoran' }).waitFor();
    await lib.expectNoHorizontalScroll(q, 'review');
    await lib.shot(q, 'review-phone');
    const save = q.getByRole('button', { name: 'Save Nexoran' });
    await save.waitFor();
    const box = await save.boundingBox();
    if (!box || box.y + box.height > 700 + 1) throw new Error('the save button is not visible without scrolling');
  }, phone);
  await check('no console errors on the phone layout', async () => lib.expectClean(phone), phone);
  await phone.close();
};
