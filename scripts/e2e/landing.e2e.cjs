'use strict';
/** The landing page: brand, hero composition, honest status labels, favicons, and layout from 320px to a wide desktop. */
module.exports.run = async ({ site, browser, lib, check }) => {
  const s = await lib.open(browser, site, { hash: '#/' });
  const p = s.page;

  await check('one h1 reads "Intelligence, organized." and the page names Nexora and Nexorans, never the old name', async () => {
    await p.getByRole('heading', { level: 1 }).waitFor();
    if ((await p.getByRole('heading', { level: 1 }).count()) !== 1) throw new Error('expected exactly one h1');
    const h1 = (await p.getByRole('heading', { level: 1 }).innerText()).replace(/\s+/g, ' ').trim();
    if (h1 !== 'Intelligence, organized.') throw new Error('h1 is: ' + h1);
    const text = await p.locator('body').innerText();
    if (/quantanor/i.test(text)) throw new Error('the old name is visible');
    if (!/Nexorans?/.test(text)) throw new Error('the page never says Nexoran');
    if (!/NEXORA/.test(text)) throw new Error('the page never says Nexora');
  }, s);

  await check('desktop: the headline is on the left and the sculpture on the right, both visible', async () => {
    await lib.shot(p, 'landing-desktop');
    const copy = await p.locator('.landing-hero__copy').boundingBox();
    const art = await p.locator('.landing-hero__art').boundingBox();
    if (!copy || !art) throw new Error('hero copy or art has no box');
    if (art.x < copy.x + copy.width * 0.8) throw new Error(`the sculpture should sit to the right of the copy (copy x ${Math.round(copy.x)}–${Math.round(copy.x + copy.width)}, art x ${Math.round(art.x)})`);
    if (art.width < 250 || art.height < 250) throw new Error(`the sculpture is too small: ${Math.round(art.width)}×${Math.round(art.height)}`);
    const painted = await p.locator('.landing-hero__art canvas, .landing-hero__art img, .landing-hero__art svg').count();
    if (!painted) throw new Error('no canvas, image or svg inside the sculpture area');
  }, s);

  await check('the two hero buttons lead to sign-up and Explore', async () => {
    const cta = p.locator('.landing-hero .landing-hero__cta');
    const create = cta.getByRole('link', { name: 'Create your first Nexoran' });
    const explore = cta.getByRole('link', { name: 'Explore the community' });
    if (!/#\/signup$/.test((await create.getAttribute('href')) || '')) throw new Error('create button does not go to sign-up');
    if (!/#\/explore$/.test((await explore.getAttribute('href')) || '')) throw new Error('explore button does not go to Explore');
  }, s);

  await check('"Where things stand" marks what works as Available and what does not as Planned', async () => {
    const row = (t) => p.locator('.landing-status__list li', { hasText: t });
    for (const t of ['Create a Nexoran by answering', 'Review and edit every detail', 'Chat with your Nexorans', 'Publish a Nexoran to the community']) {
      await row(t).getByText('Available', { exact: true }).waitFor();
    }
    for (const t of ['Real model replies from a provider', 'Connected tools and workflows']) {
      await row(t).getByText('Planned', { exact: true }).waitFor();
    }
  }, s);

  await check('the roadmap does not claim the database or the server is live', async () => {
    const grow = await p.locator('#grow').first().locator('xpath=ancestor::section').innerText();
    if (!/not connected to this app yet/i.test(grow)) throw new Error('the Today stage should say the database and server are not connected yet');
    if (!/demo mode/i.test(grow)) throw new Error('the Today stage should say it is demo mode');
  }, s);

  await check('the favicon files, touch icon and manifest all load', async () => {
    for (const f of ['favicon.svg', 'favicon-32.png', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'site.webmanifest']) {
      const r = await p.request.get(site.url + f);
      if (r.status() !== 200) throw new Error(`${f} returned ${r.status()}`);
    }
    const links = await p.locator('link[rel~="icon"]').count();
    if (links < 2) throw new Error('expected an svg and a png icon link');
  }, s);

  await check('no console errors or failed requests on the landing page', async () => lib.expectClean(s), s);

  for (const [name, width, height] of [
    ['phone 320px', 320, 640],
    ['phone 390px', 390, 800],
    ['tablet 768px', 768, 1024],
    ['laptop 1280px', 1280, 800],
    ['wide 1920px', 1920, 1080],
  ]) {
    await check(`${name}: nothing scrolls sideways and the headline stays inside the window`, async () => {
      await p.setViewportSize({ width, height });
      await p.goto(site.url + '#/');
      await p.getByRole('heading', { level: 1 }).waitFor();
      await lib.expectNoHorizontalScroll(p, name);
      const h1 = await p.getByRole('heading', { level: 1 }).boundingBox();
      if (!h1 || h1.x < 0 || h1.x + h1.width > width + 1) throw new Error('the headline leaves the window');
      if (width <= 390) {
        const art = await p.locator('.landing-hero__art').boundingBox();
        if (!art || art.width < 200) throw new Error('the sculpture should still show on a phone');
        await lib.shot(p, `landing-${width}`, { fullPage: true });
      }
    }, s);
  }

  await s.close();

  const calm = await lib.open(browser, site, { hash: '#/', reducedMotion: 'reduce', viewport: { width: 1280, height: 800 } });
  await check('with reduced motion the landing page still shows the sculpture and has no errors', async () => {
    await calm.page.getByRole('heading', { level: 1 }).waitFor();
    const art = await calm.page.locator('.landing-hero__art').boundingBox();
    if (!art || art.width < 250) throw new Error('the sculpture is missing with reduced motion');
    lib.expectClean(calm);
  }, calm);
  await calm.close();
};
