import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, test } from 'vitest';

const script = fileURLToPath(new URL('../scripts/check-workers-assets.mjs', import.meta.url));
const directories: string[] = [];
afterEach(() =>
  directories.splice(0).forEach((directory) => rmSync(directory, { recursive: true, force: true })),
);
function fixture() {
  const directory = mkdtempSync(join(tmpdir(), 'promptdiff-hosting-'));
  directories.push(directory);
  const inline = 'window.example = true;';
  const hash = createHash('sha256').update(inline).digest('base64');
  writeFileSync(join(directory, 'index.html'), `<html><script>${inline}</script></html>`);
  writeFileSync(join(directory, '404.html'), '<html>Not found</html>');
  writeFileSync(
    join(directory, '_headers'),
    `/*\n  Content-Security-Policy: script-src 'self' 'sha256-${hash}'\n/_next/static/*\n  ! Cache-Control\n  Cache-Control: public, max-age=31536000, immutable\n`,
  );
  writeFileSync(join(directory, '.assetsignore'), 'serve.json\nsecurity-headers.caddy\n');
  return directory;
}
const validate = (directory: string) =>
  execFileSync(process.execPath, [script, directory], { encoding: 'utf8', stdio: 'pipe' });

test('accepts a complete artifact and rejects HTML modified after CSP generation', () => {
  const directory = fixture();
  expect(validate(directory)).toContain('CSP matches exported HTML');
  writeFileSync(join(directory, 'index.html'), '<script>window.changed = true;</script>');
  expect(() => validate(directory)).toThrow(/CSP does not match/u);
});

test('rejects missing entry files and accidental symbolic links', () => {
  const directory = fixture();
  symlinkSync('index.html', join(directory, 'linked.html'));
  expect(() => validate(directory)).toThrow(/Symbolic links cannot be deployed/u);
  rmSync(join(directory, 'linked.html'));
  rmSync(join(directory, 'index.html'));
  expect(() => validate(directory)).toThrow(/Run npm run build/u);
});

test('rejects assets over the upload limit and public hosting helper files', () => {
  const directory = fixture(),
    largeFile = join(directory, 'large.bin');
  writeFileSync(largeFile, '');
  truncateSync(largeFile, 25 * 1024 * 1024 + 1);
  expect(() => validate(directory)).toThrow(/25 MiB limit/u);
  rmSync(largeFile);
  writeFileSync(join(directory, '.assetsignore'), '');
  expect(() => validate(directory)).toThrow(/must exclude serve.json/u);
});
