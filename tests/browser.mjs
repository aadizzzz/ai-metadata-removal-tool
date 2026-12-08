import { chromium, webkit, firefox } from 'playwright';
import { preview } from 'vite';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import JSZip from 'jszip';
const headers = Object.fromEntries(
  JSON.parse(fs.readFileSync('vercel.json')).headers[0].headers.map((h) => [h.key, h.value]),
);
const server = await preview({ preview: { host: '127.0.0.1', port: 0, headers } });
const browser = await { chromium, webkit, firefox }[process.env.ENGINE || 'chromium'].launch();
const url = 'http://127.0.0.1:' + server.httpServer.address().port;
const errors = [];
try {
  let original, hash;
  for (const width of [1280, 390, 412]) {
    const ctx = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: width < 500 });
    const p = await ctx.newPage();
    p.setDefaultTimeout(10000);
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => {
      if (m.type() === 'error') console.log(m.text().slice(0, 300));
    });
    p.on('request', (r) => {
      if (/^https?:/.test(r.url()) && !r.url().startsWith(url)) errors.push(r.url());
    });
    const button = (name) => p.getByRole('button', { name, exact: typeof name === 'string' });
    const click = async (name) => button(name).click();
    const done = async () => {
      await p.getByText('File comparison', { exact: true }).waitFor();
      await button('Clear queue').waitFor();
      await p.waitForFunction(() => !document.querySelector('fieldset:disabled'));
    };
    const download = async (name) => {
      const [d] = await Promise.all([p.waitForEvent('download'), click(name)]);
      return fs.readFileSync(await d.path());
    };
    try {
      await p.goto(url);
      await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
      const fixed = fs.readFileSync('public/icon-192.png');
      await p
        .locator('input[type=file]')
        .nth(1)
        .setInputFiles({ name: 'fixed.png', mimeType: 'image/png', buffer: fixed });
      await done();
      assert.equal(
        await p.locator('code').first().textContent(),
        (await import('node:crypto')).createHash('sha256').update(fixed).digest('hex'),
      );
      await click('Clear queue');
      if (!original) {
        for (const label of [/Photoshop Gen Fill/, /AI Upscaled PNG/, /Pixel Magic Editor/]) {
          await click(label);
          await done();
          assert.match(await p.locator('body').innerText(), /possible AI references/);
          const summary = p.getByLabel('Workspace summary').locator('dd').allTextContents();
          assert.deepEqual(await summary, ['1', '1', '0', '0']);
          await click('Binary Segments');
          assert.ok(
            (await p
              .getByRole('table', { name: /segments in this inspection/ })
              .getByRole('row')
              .count()) > 1,
          );
          await click('Raw Metadata');
          await p.getByRole('region', { name: 'Raw metadata excerpts and offsets' }).waitFor();
          await click('Forensic Split');
          const bytes = await download('Download original');
          if (label.source.includes('Pixel')) {
            original = bytes;
            hash = await p.locator('code').first().textContent();
            await click('Create privacy copy');
            await done();
            await button('Download output').waitFor();
            assert.ok((await download('Download output')).length < bytes.length);
            await click('Binary Segments');
            await p.getByLabel('File version').selectOption('output');
            assert.ok(
              (await p
                .getByRole('table', { name: /segments in this inspection/ })
                .getByRole('row')
                .count()) > 1,
            );
            await click('Forensic Split');
          } else {
            await click('Remove selected fields from this photo');
            await done();
            await button('Download output').waitFor();
            assert.match(await p.locator('body').innerText(), /No recognized AI references/);
          }
          await click('Clear queue');
        }
        console.log('Three local samples, selective removal and privacy copy passed');
      }
      const file = { name: 'sample.jpg', mimeType: 'image/jpeg', buffer: original };
      await p
        .locator('input[type=file]')
        .first()
        .setInputFiles([file, { ...file, name: 'bad.jpg', buffer: Buffer.from([255, 216, 255]) }, file]);
      await done();
      assert.equal(await p.locator('code').first().textContent(), hash);
      assert.match(await p.locator('body').innerText(), /bad.jpg/);
      assert.ok(
        await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        'horizontal overflow',
      );
      await click('Remove selected fields from this photo');
      await done();
      await button('ZIP outputs (1)').waitFor();
      const zip = await download('ZIP originals (2)');
      assert.equal(Object.keys((await JSZip.loadAsync(zip)).files).length, 2);
      await click('Show');
      await click('1:1');
      await click('Apply edit');
      await p.getByText(/Re-encoded image inspected|Partial check/).waitFor();
      assert.deepEqual([...(await download('Download output')).slice(0, 4)], [137, 80, 78, 71]);
      await click('Show');
      await click('Apply edit');
      await button('Show').waitFor();
      await click('Clear queue');
      await ctx.setOffline(true);
      await p.reload();
      await p
        .locator('input[type=file]')
        .nth(2)
        .setInputFiles({ name: 'images.zip', mimeType: 'application/zip', buffer: zip });
      await done();
      await button('ZIP originals (2)').waitFor();
      assert.equal(await p.locator('code').first().textContent(), hash);
      await p.goto(url + '/privacy/');
      await p.getByRole('heading', { name: 'How PureMeta handles photos' }).waitFor();
      console.log(
        width,
        'px: identical hash, corrupt-file isolation, ZIP counts, chained edits and offline import passed',
      );
    } catch (e) {
      console.log((await p.locator('body').innerText()).slice(0, 2100));
      throw e;
    } finally {
      await ctx.close();
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
