import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { securityHeaders } from './security.mjs';

async function htmlFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) =>
      entry.isDirectory()
        ? htmlFiles(join(directory, entry.name))
        : entry.name.endsWith('.html')
          ? [join(directory, entry.name)]
          : [],
    ),
  );
  return nested.flat();
}
const files = await htmlFiles('out');
const scripts = [];
for (const file of files) {
  const html = await readFile(file, 'utf8');
  for (const [, attributes, body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/giu)) {
    if (!/\bsrc\s*=/iu.test(attributes) && body) scripts.push(body);
  }
}
if (!files.length || !scripts.length)
  throw new Error('No exported HTML scripts found. Build the Next.js static export first.');
const headers = securityHeaders(scripts);
for (const [name, value] of Object.entries(headers)) {
  if (`  ${name}: ${value}`.length > 2000)
    throw new Error(`Header ${name} exceeds Cloudflare's 2,000-character line limit.`);
}
const pairs = Object.entries(headers).map(([key, value]) => ({ key, value }));
const immutable = 'public, max-age=31536000, immutable';
await Promise.all([
  writeFile('out/.assetsignore', 'serve.json\nsecurity-headers.caddy\n'),
  writeFile(
    'out/_headers',
    `/*\n${Object.entries(headers)
      .map(([key, value]) => `  ${key}: ${value}`)
      .join('\n')}\n\n/_next/static/*\n  ! Cache-Control\n  Cache-Control: ${immutable}\n`,
  ),
  writeFile(
    'out/serve.json',
    JSON.stringify(
      {
        directoryListing: false,
        cleanUrls: true,
        trailingSlash: true,
        headers: [
          { source: '**', headers: pairs },
          { source: '_next/static/**', headers: [{ key: 'Cache-Control', value: immutable }] },
        ],
      },
      null,
      2,
    ),
  ),
  writeFile(
    'out/security-headers.caddy',
    `header {\n${Object.entries(headers)
      .map(([key, value]) => `  ${key} "${value}"`)
      .join(
        '\n',
      )}\n}\n@immutable path /_next/static/*\nheader @immutable Cache-Control "${immutable}"\n`,
  ),
]);
console.log(`Prepared security headers and caching for ${files.length} static HTML pages.`);
