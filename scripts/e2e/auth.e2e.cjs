'use strict';
/** Sign up, sign in, sign out, validation, the not-found page and the draft legal pages. */
module.exports.run = async ({ site, browser, lib, check }) => {
  const email = lib.uniqueEmail('auth');
  const password = 'correct horse battery';

  const s = await lib.open(browser, site, { hash: '#/signup' });
  await check('sign-up: submitting an empty form shows a message on each field and focuses the first', async () => {
    await s.page.getByRole('button', { name: 'Create account' }).click();
    await s.page.getByText('Use 2–40 characters for your name.').waitFor();
    await s.page.getByText('Enter your email address.').waitFor();
    await s.page.getByText('Enter a password.').waitFor();
    try {
      await s.page.waitForFunction(() => document.activeElement && document.activeElement.getAttribute('name') === 'name', null, { timeout: 3000 });
    } catch {
      throw new Error('expected focus on the name field, got: ' + (await s.page.evaluate(() => document.activeElement && document.activeElement.getAttribute('name'))));
    }
  }, s);

  await check('sign-up: a short password is explained, and the form never reveals it unless asked', async () => {
    await s.page.getByLabel('Your name', { exact: true }).fill('Sam Rivera');
    await s.page.getByLabel('Email', { exact: true }).fill(email);
    await s.page.getByLabel('Password', { exact: true }).fill('short');
    await s.page.getByRole('button', { name: 'Create account' }).click();
    await s.page.getByText('Use at least 8 characters.').waitFor();
    const type = await s.page.getByLabel('Password', { exact: true }).getAttribute('type');
    if (type !== 'password') throw new Error('password field should be masked, type=' + type);
    await s.page.getByLabel('Show it as I type').check();
    const shown = await s.page.getByLabel('Password', { exact: true }).getAttribute('type');
    if (shown !== 'text') throw new Error('password should show after ticking the box');
  }, s);

  await check('sign-up: a valid form creates the account and opens the app', async () => {
    await s.page.getByLabel('Password', { exact: true }).fill(password);
    await s.page.getByRole('button', { name: 'Create account' }).click();
    await s.page.waitForURL(/#\/app$/);
    await s.page.getByRole('button', { name: 'Sign out' }).waitFor();
  }, s);

  await check('sign-out returns to the home page and the app route is guarded again', async () => {
    await s.page.getByRole('button', { name: 'Sign out' }).click();
    await s.page.waitForURL(/#\/$/);
    await s.page.goto(site.url + '#/app/settings');
    await s.page.waitForURL(/#\/signin\?next=%2Fapp%2Fsettings/);
  }, s);

  await check('sign-in: wrong password gives one generic message and keeps the email', async () => {
    await s.page.getByLabel('Email', { exact: true }).fill(email);
    await s.page.getByLabel('Password', { exact: true }).fill('not the password');
    await s.page.getByRole('button', { name: 'Sign in' }).click();
    await s.page.getByText('Email or password is incorrect.').waitFor();
    const kept = await s.page.getByLabel('Email', { exact: true }).inputValue();
    if (kept !== email) throw new Error('email was cleared');
  }, s);

  await check('sign-in: the right password returns to the page you were sent from (?next=)', async () => {
    await s.page.getByLabel('Password', { exact: true }).fill(password);
    await s.page.getByRole('button', { name: 'Sign in' }).click();
    await s.page.waitForURL(/#\/app\/settings$/);
  }, s);
  await check('sign-up: an email that is already registered is reported on the email field', async () => {
    await s.page.getByRole('button', { name: 'Sign out' }).click();
    await s.page.waitForURL(/#\/$/);
    await s.page.goto(site.url + '#/signup');
    await s.page.getByLabel('Your name', { exact: true }).fill('Someone Else');
    await s.page.getByLabel('Email', { exact: true }).fill(email.toUpperCase());
    await s.page.getByLabel('Password', { exact: true }).fill(password);
    await s.page.getByRole('button', { name: 'Create account' }).click();
    await s.page.getByText('An account with this email already exists.').first().waitFor();
    const invalid = await s.page.getByLabel('Email', { exact: true }).getAttribute('aria-invalid');
    if (invalid !== 'true') throw new Error('the email field is not marked invalid');
  }, s);
  await check('no console errors or failed requests during the account journey', async () => lib.expectClean(s), s);
  await s.close();

  const phone = await lib.open(browser, site, { viewport: { width: 320, height: 640 }, hash: '#/signup' });
  await check('sign-up and sign-in fit a 320px phone without sideways scrolling', async () => {
    await lib.expectNoHorizontalScroll(phone.page, 'sign-up');
    await phone.page.goto(site.url + '#/signin');
    await phone.page.getByRole('heading', { level: 1, name: 'Sign in' }).waitFor();
    await lib.expectNoHorizontalScroll(phone.page, 'sign-in');
    await lib.shot(phone.page, 'auth-phone');
  }, phone);
  await phone.close();

  const pub = await lib.open(browser, site, { hash: '#/privacy' });
  await check('privacy and terms are labelled as drafts and each has one h1', async () => {
    for (const [hash, title] of [['#/privacy', 'Privacy'], ['#/terms', 'Terms']]) {
      await pub.page.goto(site.url + hash);
      await pub.page.getByRole('heading', { level: 1, name: title }).waitFor();
      await pub.page.getByText('has not been reviewed by a lawyer').waitFor();
      if ((await pub.page.locator('h1').count()) !== 1) throw new Error(title + ': expected one h1');
    }
  }, pub);
  await check('the Trust page lists what is done and what is open, links from the footer, and claims no certification', async () => {
    await pub.page.goto(site.url + '#/');
    await pub.page.locator('footer').getByRole('link', { name: 'Trust' }).click();
    await pub.page.getByRole('heading', { level: 1, name: 'Trust' }).waitFor();
    await pub.page.getByText('Not legal advice').waitFor();
    await pub.page.getByText('No cookies are set').waitFor();
    await pub.page.getByText('no legal entity, licence details or contact address are published yet').waitFor();
    const t = await pub.page.locator('main').innerText();
    if (/\bcertified\b(?! |\.)|fully compliant|GDPR compliant/i.test(t.replace('not a certificate',''))) throw new Error('the Trust page must not claim compliance');
  }, pub);
  await check('an unknown address shows a helpful not-found page with a way back', async () => {
    await pub.page.goto(site.url + '#/nothing/here');
    await pub.page.getByRole('heading', { level: 1, name: 'We couldn’t find that page' }).waitFor();
    await pub.page.getByRole('link', { name: 'Go to the home page' }).waitFor();
  }, pub);
  await check('no console errors on the public pages', async () => lib.expectClean(pub), pub);
  await pub.close();
};
