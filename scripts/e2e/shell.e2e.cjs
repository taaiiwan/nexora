'use strict';
/** App core checks: routing, the not-found/guard behaviour and the shell. Runs against the real build. */
module.exports.run = async ({ site, browser, lib, check }) => {
  const s = await lib.open(browser, site, { hash: '#/' });
  await check('the home route renders inside the public shell with a skip link and one main landmark', async () => {
    await s.page.waitForSelector('main#main');
    if ((await s.page.locator('main').count()) !== 1) throw new Error('expected exactly one <main>');
    if (!(await s.page.locator('a.skip-link').count())) throw new Error('missing skip link');
    const title = await s.page.title();
    if (!/Nexora/.test(title)) throw new Error('title does not mention Nexora: ' + title);
  }, s);
  await check('signed-out visit to an app route is sent to sign-in with ?next=', async () => {
    await s.page.goto(site.url + '#/app/create');
    await s.page.waitForURL(/#\/signin\?next=%2Fapp%2Fcreate/);
  }, s);
  await check('an unknown route shows the not-found page, not a blank screen', async () => {
    await s.page.goto(site.url + '#/does-not-exist');
    await s.page.waitForSelector('main h1');
    const h = await s.page.locator('main h1').first().innerText();
    if (!h.trim()) throw new Error('empty heading');
  }, s);
  await check('no console errors or failed requests on these routes', async () => lib.expectClean(s), s);
  await s.close();
};
