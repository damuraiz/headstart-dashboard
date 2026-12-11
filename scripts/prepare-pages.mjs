import { copyFile, readFile, writeFile } from 'node:fs/promises';

const outputRoot = new URL('../dist/', import.meta.url);

const appHtml = new URL('eca-picker/index.html', outputRoot);
const policy = [
  "default-src 'self'", "base-uri 'self'", "object-src 'none'", "form-action 'self'",
  "script-src 'self' https://www.googletagmanager.com",
  "style-src 'self' 'unsafe-inline'", "font-src 'self' data:",
  "img-src 'self' data: blob: https://*.google-analytics.com https://*.googletagmanager.com",
  "connect-src 'self' https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com",
].join('; ');
const html = await readFile(appHtml, 'utf8');
await Promise.all([
  writeFile(appHtml, html.replace('<meta charset="UTF-8" />',
    `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`)),
  copyFile(new URL('./pages-index.html', import.meta.url), new URL('index.html', outputRoot)),
  copyFile(new URL('eca-picker/robots.txt', outputRoot), new URL('robots.txt', outputRoot)),
  writeFile(new URL('.nojekyll', outputRoot), ''),
]);
