'use strict';
/** The signed-in shell: dashboard, settings, mobile navigation and deleting an account. */
module.exports.run = async ({ site, browser, lib, check }) => {
  const email = lib.uniqueEmail('app');
  const password = 'correct horse battery';

  const s = await lib.open(browser, site, { hash: '#/' });
  await lib.signUp(s.page, site, { name: 'Sam Rivera', email, password });

  await check('dashboard greets the person by first name and shows honest, real numbers', async () => {
    await s.page.getByRole('heading', { level: 1, name: 'Welcome, Sam' }).waitFor();
    await s.page.getByText('0 of 50').waitFor();
    await s.page.getByText('Messages sent in the last 24 hours').waitFor();
    await s.page.getByText('Replies are demo replies', { exact: true }).waitFor();
  }, s);

  await check('a new account sees how to create the first Nexoran, by either route', async () => {
    await s.page.getByRole('heading', { name: 'Create your first Nexoran' }).waitFor();
    await s.page.getByRole('link', { name: 'Answer six short questions' }).waitFor();
    await s.page.getByRole('link', { name: 'Describe it in your own words' }).waitFor();
  }, s);

  await check('My Nexorans shows an empty state with a way to create one', async () => {
    await s.page.getByRole('link', { name: 'My Nexorans' }).first().click();
    await s.page.getByRole('heading', { level: 1, name: 'My Nexorans' }).waitFor();
    await s.page.getByRole('heading', { name: 'You have not made a Nexoran yet' }).waitFor();
    await s.page.getByRole('heading', { name: 'Saved from the community' }).waitFor();
  }, s);

  await check('settings: the name is validated, saved, and shown in the app', async () => {
    await s.page.getByRole('link', { name: 'Settings' }).first().click();
    await s.page.getByRole('heading', { level: 1, name: 'Settings' }).waitFor();
    const save = s.page.getByRole('button', { name: 'Save changes' });
    if (!(await save.isDisabled())) throw new Error('Save should be disabled until something changes');
    const name = s.page.getByLabel('Your name', { exact: true });
    await name.fill('A');
    await save.click();
    await s.page.getByText('Use 2–40 characters for your name.').waitFor();
    await name.fill('Samira Rivera');
    await save.click();
    await s.page.getByText('Your name was updated.').waitFor();
    await s.page.locator('.app-sidebar__name', { hasText: 'Samira Rivera' }).waitFor();
  }, s);

  await check('settings: usage and data location are explained, with no invented figures', async () => {
    await s.page.getByText('Characters sent in the last 24 hours').waitFor();
    await s.page.getByText('Cost is not measured in this build.').waitFor();
    await s.page.getByText('stored in this browser only', { exact: false }).first().waitFor();
  }, s);

  await check('delete account: needs the email typed, Escape cancels, focus returns to the button', async () => {
    const trigger = s.page.getByRole('button', { name: 'Delete my account…' });
    await trigger.click();
    const dialog = s.page.getByRole('dialog', { name: 'Delete your account?' });
    await dialog.waitFor();
    const confirm = dialog.getByRole('button', { name: /Delete account and everything in it/ });
    if (!(await confirm.isDisabled())) throw new Error('confirm should start disabled');
    await dialog.getByLabel(`Type ${email} to confirm`).fill('someone-else@example.com');
    if (!(await confirm.isDisabled())) throw new Error('confirm should stay disabled for a different email');
    await s.page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    try {
      await s.page.waitForFunction(() => /Delete my account/.test((document.activeElement && document.activeElement.textContent) || ''), null, { timeout: 3000 });
    } catch {
      throw new Error('focus did not return to the trigger: ' + (await s.page.evaluate(() => document.activeElement && document.activeElement.textContent)));
    }
  }, s);

  await check('delete account: confirming removes it, says so once, and the account can no longer sign in', async () => {
    await s.page.getByRole('button', { name: 'Delete my account…' }).click();
    const dialog = s.page.getByRole('dialog', { name: 'Delete your account?' });
    await dialog.getByLabel(`Type ${email} to confirm`).fill(email.toUpperCase());
    await dialog.getByRole('button', { name: /Delete account and everything in it/ }).click();
    await s.page.waitForURL(/#\/$/);
    await s.page.getByText('Your account and everything in it has been deleted.').waitFor();
    if (await s.page.getByText('Your session has ended').count()) throw new Error('a misleading "session ended" message appeared');
    await s.page.goto(site.url + '#/signin');
    await s.page.getByLabel('Email', { exact: true }).fill(email);
    await s.page.getByLabel('Password', { exact: true }).fill(password);
    await s.page.getByRole('button', { name: 'Sign in' }).click();
    await s.page.getByText('Email or password is incorrect.').waitFor();
  }, s);
  await check('no console errors or failed requests in the signed-in app', async () => lib.expectClean(s), s);
  await s.close();

  const none = await lib.open(browser, site, { query: '?provider=none', hash: '#/' });
  await lib.signUp(none.page, site, { name: 'Pat Lee', email: lib.uniqueEmail('none'), password, query: '?provider=none' });
  await check('wide screens show the sidebar and not the phone top bar', async () => {
    await none.page.waitForSelector('.app-sidebar');
    const bar = await none.page.locator('.app-topbar').isVisible();
    const side = await none.page.locator('.app-sidebar').isVisible();
    if (bar || !side) throw new Error(`topbar visible=${bar}, sidebar visible=${side}`);
  }, none);
  await check('with no provider configured, the dashboard says so and explains the setup', async () => {
    await none.page.getByText('No AI provider is connected', { exact: true }).waitFor();
    await none.page.getByText('AI_PROVIDER, AI_API_KEY and AI_MODEL', { exact: false }).waitFor();
  }, none);
  await none.close();

  const phone = await lib.open(browser, site, { viewport: { width: 320, height: 700 }, hash: '#/' });
  await lib.signUp(phone.page, site, { name: 'Kim Ode', email: lib.uniqueEmail('phone'), password });
  await check('phone: dashboard, My Nexorans and settings fit 320px, and the menu navigates', async () => {
    await phone.page.getByRole('heading', { level: 1, name: 'Welcome, Kim' }).waitFor();
    await lib.expectNoHorizontalScroll(phone.page, 'dashboard');
    await lib.shot(phone.page, 'app-phone-dashboard');
    await phone.page.getByRole('button', { name: 'Open menu' }).click();
    await phone.page.getByRole('link', { name: 'My Nexorans' }).click();
    await phone.page.getByRole('heading', { level: 1, name: 'My Nexorans' }).waitFor();
    await lib.expectNoHorizontalScroll(phone.page, 'my nexorans');
    await phone.page.goto(site.url + '#/app/settings');
    await phone.page.getByRole('heading', { level: 1, name: 'Settings' }).waitFor();
    await lib.expectNoHorizontalScroll(phone.page, 'settings');
    await lib.shot(phone.page, 'app-phone-settings');
  }, phone);
  await check('no console errors on the phone layout', async () => lib.expectClean(phone), phone);
  await phone.close();
};
