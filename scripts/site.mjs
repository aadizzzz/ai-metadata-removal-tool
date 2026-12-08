import fs from 'node:fs';
import { createHash } from 'node:crypto';
const guides = JSON.parse(fs.readFileSync('src/guides.json')),
  base = 'https://puremeta-inky.vercel.app/',
  urls = ['/'];
for (const [key, [title, ...body]] of Object.entries(guides)) {
  fs.mkdirSync('dist/' + key, { recursive: true });
  urls.push('/' + key + '/');
  fs.writeFileSync(
    'dist/' + key + '/index.html',
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
      title +
      ' | PureMeta</title><link rel="canonical" href="' +
      base +
      key +
      '/"><meta name="description" content="' +
      body[0] +
      '"><style>body{font:18px/1.7 system-ui;max-width:42rem;margin:8vh auto;padding:1rem;color:#172236}a{color:#164da9}h1{line-height:1.2}</style><main><a href="/">PureMeta / Image tools</a><h1>' +
      title +
      '</h1>' +
      body.map((p) => '<p>' + p + '</p>').join('') +
      '<a href="/">Open the image inspector</a></main></html>',
  );
}
fs.writeFileSync(
  'dist/sitemap.xml',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    urls.map((u) => '<url><loc>' + base + u.slice(1) + '</loc></url>').join('') +
    '</urlset>',
);
urls.push(
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/manifest.json',
  ...fs.readdirSync('dist/assets').map((f) => '/assets/' + f),
);
const hash = createHash('sha256');
for (const u of urls)
  hash.update(u).update(fs.readFileSync('dist' + u + (u.endsWith('/') ? 'index.html' : '')));
fs.writeFileSync(
  'dist/sw.js',
  'const cacheName="puremeta-' +
    hash.digest('hex').slice(0, 16) +
    '",urls=' +
    JSON.stringify(urls) +
    ';\n' +
    fs.readFileSync('scripts/offline.js', 'utf8'),
);
