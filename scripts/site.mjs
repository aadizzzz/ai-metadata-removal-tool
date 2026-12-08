import fs from 'node:fs';
import { createHash } from 'node:crypto';

const guides = JSON.parse(fs.readFileSync('src/guides.json', 'utf8'));
const base = 'https://puremeta-inky.vercel.app/';
const urls = ['/'];
const template = fs.readFileSync('dist/guide.html', 'utf8');
const escapeHtml = (text) =>
  String(text).replace(
    /[&<>"']/g,
    (character) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[character],
  );

function relatedCard(slug) {
  const guide = guides[slug];
  return `<a class="pm-library-card" href="/${escapeHtml(slug)}/">
    <span class="pm-library-category">${escapeHtml(guide.category)}</span>
    <strong>${escapeHtml(guide.title)}</strong>
    <p>${escapeHtml(guide.summary)}</p>
    <span class="pm-card-arrow" aria-hidden="true">↗</span>
  </a>`;
}

function renderGuide(guide) {
  const sectionId = (index) => `section-${index + 1}`;
  const sections = guide.sections
    .map(
      ([heading, body], index) => `
    <section class="pm-guide-section" id="${sectionId(index)}">
      <h2>${escapeHtml(heading)}</h2>
      <p>${escapeHtml(body)}</p>
    </section>`,
    )
    .join('');
  const sectionLinks = guide.sections
    .map(([heading], index) => `<a href="#${sectionId(index)}">${escapeHtml(heading)}</a>`)
    .join('');
  return `<nav class="pm-guide-breadcrumb" aria-label="Breadcrumb">
    <a href="/#guides">← All guides</a>
  </nav>
  <div class="pm-guide-hero">
    <span class="pm-guide-category">${escapeHtml(guide.category)}</span>
    <h1>${escapeHtml(guide.title)}</h1>
    <p>${escapeHtml(guide.summary)}</p>
  </div>
  <div class="pm-guide-layout">
    <article class="pm-guide-article">
      ${sections}
      <div class="pm-guide-tip">
        <p>${escapeHtml(guide.note)}</p>
        <a class="pm-guide-button" href="/">Open PureMeta <span aria-hidden="true">↗</span></a>
      </div>
    </article>
    <aside class="pm-guide-aside">
      <nav aria-label="On this page">
        <h2>On this page</h2>${sectionLinks}
      </nav>
    </aside>
  </div>
  <section class="pm-guide-related" aria-labelledby="related-guides">
    <h2 id="related-guides">Related guides</h2>
    <div class="pm-library-grid">${guide.related.map(relatedCard).join('')}</div>
  </section>`;
}

for (const [slug, guide] of Object.entries(guides)) {
  const page = template
    .replace('__GUIDE_TITLE__', () => escapeHtml(guide.title))
    .replace('__GUIDE_DESCRIPTION__', () => escapeHtml(guide.summary))
    .replace('__GUIDE_CANONICAL__', () => escapeHtml(new URL(slug + '/', base).href))
    .replace('__GUIDE_CONTENT__', () => renderGuide(guide));
  fs.mkdirSync('dist/' + slug, { recursive: true });
  fs.writeFileSync('dist/' + slug + '/index.html', page);
  urls.push('/' + slug + '/');
}
fs.unlinkSync('dist/guide.html');

fs.writeFileSync(
  'dist/sitemap.xml',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    urls.map((url) => '<url><loc>' + new URL(url, base).href + '</loc></url>').join('') +
    '</urlset>',
);
urls.push(
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/manifest.json',
  ...fs.readdirSync('dist/assets').map((fileName) => '/assets/' + fileName),
);
const hash = createHash('sha256');
for (const url of urls) {
  hash.update(url).update(fs.readFileSync('dist' + url + (url.endsWith('/') ? 'index.html' : '')));
}
const worker = fs.readFileSync('scripts/offline.js', 'utf8');
hash.update(worker);
fs.writeFileSync(
  'dist/sw.js',
  `const cacheName = "puremeta-${hash.digest('hex').slice(0, 16)}", urls = ${JSON.stringify(urls)};\n` +
    worker,
);
