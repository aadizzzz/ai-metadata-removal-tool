import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium, webkit, firefox } from 'playwright';
import { preview } from 'vite';

const guides = JSON.parse(fs.readFileSync('src/guides.json', 'utf8'));
const {
  headers: [rule],
} = JSON.parse(fs.readFileSync('vercel.json', 'utf8'));
const headers = Object.fromEntries(rule.headers.map(({ key, value }) => [key, value]));
const server = await preview({ preview: { host: '127.0.0.1', port: 0, headers } });
const local = 'http://127.0.0.1:' + server.httpServer.address().port;
const engine = process.env.ENGINE || 'chromium';
const browser = await { chromium, webkit, firefox }[engine].launch();

try {
  // Check the generated pages before any JavaScript runs.
  const staticContext = await browser.newContext({ javaScriptEnabled: false });
  const staticPage = await staticContext.newPage();
  for (const [slug, guide] of Object.entries(guides)) {
    const response = await staticPage.goto(local + '/' + slug + '/');
    assert.equal(response?.status(), 200);
    assert.equal(await staticPage.locator('h1').textContent(), guide.title);
    assert.equal(await staticPage.locator('article h2').count(), guide.sections.length);
    assert.equal(
      await staticPage.locator('link[rel="canonical"]').getAttribute('href'),
      'https://puremeta-inky.vercel.app/' + slug + '/',
    );
    assert.equal(
      await staticPage
        .locator('.pm-guide-layout')
        .evaluate((element) => getComputedStyle(element).display),
      'grid',
    );
  }
  await staticContext.close();

  for (const [width, theme] of [
    [1280, 'light'],
    [390, 'dark'],
    [320, 'light'],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height: 850 },
      colorScheme: theme === 'dark' ? 'light' : 'dark',
    });
    const page = await context.newPage();
    await page.addInitScript((preference) => localStorage.setItem('puremeta-theme', preference), theme);
    const checkWidth = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    await page.goto(local + '/');
    const library = page.getByRole('navigation', { name: 'Image privacy and format guides' });
    await library.waitFor();
    assert.equal(await library.getByRole('link').count(), Object.keys(guides).length);
    assert.equal((await page.locator('main').innerText()).includes(String.raw`\n`), false);
    assert.equal(await checkWidth(), true, 'Homepage overflows at ' + width);
    await library.getByRole('link', { name: /Compare iPhone photo imports/ }).click();
    await page.waitForFunction(
      (preference) => document.documentElement.dataset.theme === preference,
      theme,
    );
    assert.equal(await checkWidth(), true, 'Guide overflows at ' + width);
    await page
      .getByRole('navigation', { name: 'On this page' })
      .getByRole('link', { name: 'Import from Files' })
      .click();
    assert.ok(page.url().endsWith('#section-1'));
    if (process.env.PUREMETA_SCREENSHOTS && width !== 320)
      await page.screenshot({
        path: process.env.PUREMETA_SCREENSHOTS + '/guide-' + width + '.png',
        fullPage: true,
      });
    await page.getByRole('link', { name: /Open PureMeta/ }).click();
    await library.waitFor();
    await context.close();
  }

  // Serve the local build behind a mocked Vercel hostname. Both SDKs must request first-party scripts.
  const hosted = 'https://puremeta-smoke.vercel.app';
  const analytics = '/_vercel/insights/script.js';
  const speed = '/_vercel/speed-insights/script.js';
  const context = await browser.newContext({ serviceWorkers: 'block' });
  await context.route(hosted + '/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if ([analytics, speed].includes(path)) {
      await route.fulfill({ contentType: 'application/javascript', body: '' });
      return;
    }
    await route.fulfill({ response: await context.request.get(local + path) });
  });
  const page = await context.newPage();
  for (const path of ['/', '/iphone-metadata/']) {
    const requests = [analytics, speed].map((script) =>
      page.waitForResponse(hosted + script, { timeout: 8000 }),
    );
    await page.goto(hosted + path);
    assert.ok((await Promise.all(requests)).every((response) => response.ok()));
  }
  await context.close();
  console.log(
    engine +
      ': 10 prerendered guides, responsive layouts, theme, navigation, and Vercel script loading passed',
  );
} finally {
  await browser.close();
  await server.close();
}
