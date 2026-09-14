import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
  mkdtempSync,
} from 'node:fs';
import { resolve, join } from 'node:path';
import { createCipheriv, randomBytes, createHash } from 'node:crypto';
// Pauses only this Compose project's writers. The encrypted archive excludes .env.
const target = resolve('.cache/backups');
mkdirSync(target, { recursive: true, mode: 0o700 });
const folder = mkdtempSync(join(target, 'staging-'));
const key = Buffer.from(process.env.EVIDENCE_ENCRYPTION_KEY || '', 'hex');
if (key.length !== 32) throw new Error('Evidence key required');
const docker = (args: string[]) =>
  execFileSync('docker', args, { maxBuffer: 512 * 1024 * 1024 });
const compose = (args: string[]) => docker(['compose', ...args]);
const serviceContainer = (service: string) =>
  compose(['ps', '-aq', service]).toString().trim();
try {
  compose(['stop', 'web', 'api', 'ai-worker', 'keycloak', 'objectstore']);
  writeFileSync(
    join(folder, 'database.dump'),
    compose([
      'exec',
      '-T',
      'postgres',
      'pg_dump',
      '-U',
      'qeemah',
      '-d',
      'qeemah',
      '-Fc',
    ]),
    { mode: 0o600 },
  );
  for (const [service, path] of [
    ['objectstore', '/data'],
    ['keycloak', '/opt/keycloak/data'],
  ]) {
    const tar = docker([
      'run',
      '--rm',
      '--network',
      'none',
      '--volumes-from',
      serviceContainer(service) + ':ro',
      '--entrypoint',
      'tar',
      'qeemahflow-postgres',
      '-C',
      path,
      '-cf',
      '-',
      '.',
    ]);
    writeFileSync(join(folder, service + '.tar'), tar, { mode: 0o600 });
  }
  const manifest = {
    createdAt: new Date().toISOString(),
    storageEngine: 'seaweedfs-4.46',
    identityImage: 'quay.io/keycloak/keycloak:26.7.3',
    services: ['postgres', 'objectstore', 'keycloak'],
    files: ['database.dump', 'objectstore.tar', 'keycloak.tar'].map((name) => ({
      name,
      sha256: createHash('sha256')
        .update(readFileSync(join(folder, name)))
        .digest('hex'),
    })),
    encryption: 'AES-256-GCM',
    keyReference: 'Existing EVIDENCE_ENCRYPTION_KEY, retained separately',
  };
  writeFileSync(
    join(folder, 'manifest.json'),
    JSON.stringify(manifest, null, 2),
  );
  const archive = execFileSync('tar', ['-C', folder, '-cf', '-', '.'], {
    maxBuffer: 512 * 1024 * 1024,
  });
  const iv = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from('qeemah-backup-v1'));
  const encrypted = Buffer.concat([cipher.update(archive), cipher.final()]);
  const output = join(target, 'qeemah-' + Date.now() + '.qfb');
  writeFileSync(
    output,
    Buffer.concat([Buffer.from('QFB1'), iv, cipher.getAuthTag(), encrypted]),
    { mode: 0o600 },
  );
  console.log(
    JSON.stringify({ backup: output, bytes: encrypted.length, manifest }),
  );
} finally {
  rmSync(folder, { recursive: true, force: true });
  compose(['start', 'objectstore', 'keycloak', 'ai-worker', 'api', 'web']);
}
