import { execFileSync, spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

// Ephemeral test-only TLS lets all engines exercise the real production CSP.
const directory = await mkdtemp(join(tmpdir(), 'promptdiff-test-tls-'));
const certificate = join(directory, 'certificate.pem'),
  key = join(directory, 'key.pem');
execFileSync(
  'openssl',
  [
    'req',
    '-x509',
    '-newkey',
    'ec',
    '-pkeyopt',
    'ec_paramgen_curve:P-256',
    '-nodes',
    '-days',
    '1',
    '-keyout',
    key,
    '-out',
    certificate,
    '-subj',
    '/CN=localhost',
    '-addext',
    'subjectAltName=DNS:localhost,IP:127.0.0.1',
  ],
  { stdio: 'ignore' },
);
const server = spawn(
  process.execPath,
  [
    resolve('node_modules/serve/build/main.js'),
    'out',
    '--config',
    'serve.json',
    '--no-clipboard',
    '--listen',
    '4173',
    '--ssl-cert',
    certificate,
    '--ssl-key',
    key,
  ],
  { stdio: 'inherit' },
);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.kill(signal));
server.on('exit', async (code) => {
  await rm(directory, { recursive: true, force: true });
  process.exit(code ?? 0);
});
