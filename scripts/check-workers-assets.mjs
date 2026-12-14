import { createHash } from 'node:crypto';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';

const directory = resolve(process.argv[2] ?? 'out');
const required = ['index.html', '404.html', '_headers', '.assetsignore'];
for (const name of required) {
  try {
    if (!(await stat(join(directory, name))).isFile()) throw new Error('Not a file');
  } catch {
    throw new Error(`Missing ${name}. Run npm run build before validating or deploying assets.`);
  }
}
const headers = await readFile(join(directory, '_headers'), 'utf8');
const ignored = (await readFile(join(directory, '.assetsignore'), 'utf8')).split(/\r?\n/u);
for (const helper of ['serve.json', 'security-headers.caddy']) {
  if (!ignored.includes(helper)) throw new Error(`.assetsignore must exclude ${helper}.`);
}
if (!headers.includes('! Cache-Control') || !headers.includes('max-age=31536000, immutable'))
  throw new Error('Missing Cloudflare cache override. Rebuild the hosting headers.');

let count = 0,
  totalBytes = 0;
async function inspect(folder) {
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name),
      name = relative(directory, path);
    if (entry.isSymbolicLink()) throw new Error(`Symbolic links cannot be deployed: ${name}`);
    if (entry.isDirectory()) {
      await inspect(path);
      continue;
    }
    if (!entry.isFile()) throw new Error(`Unsupported asset: ${name}`);
    const { size } = await stat(path);
    if (size > 25 * 1024 * 1024)
      throw new Error(`Asset exceeds Cloudflare's 25 MiB limit: ${name}`);
    count++;
    totalBytes += size;
    if (count > 20_000) throw new Error('Export exceeds the free plan limit of 20,000 files.');
    if (name.endsWith('.html')) {
      const html = await readFile(path, 'utf8');
      for (const [, attributes, script] of html.matchAll(
        /<script\b([^>]*)>([\s\S]*?)<\/script>/giu,
      )) {
        if (/\bsrc\s*=/iu.test(attributes) || !script) continue;
        const hash = createHash('sha256').update(script).digest('base64');
        if (!headers.includes(`'sha256-${hash}'`))
          throw new Error(
            `CSP does not match ${name}. Deploy HTML and headers from the same build.`,
          );
      }
    }
  }
}
await inspect(directory);
console.log(
  `Cloudflare asset checks passed: ${count} files, ${(totalBytes / 1024 / 1024).toFixed(2)} MiB, CSP matches exported HTML.`,
);
