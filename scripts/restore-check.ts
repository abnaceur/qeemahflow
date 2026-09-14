import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import {
  readFileSync,
  writeFileSync,
  mkdtempSync,
  rmSync,
  mkdirSync,
} from 'node:fs';
import { resolve, join } from 'node:path';
import { createDecipheriv, createHash } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { hash } from '../packages/rules/src';
async function main() {
  const backup = process.argv[2];
  if (!backup) throw new Error('Pass the .qfb archive path');
  const data = readFileSync(backup),
    key = Buffer.from(process.env.EVIDENCE_ENCRYPTION_KEY || '', 'hex');
  if (data.subarray(0, 4).toString() !== 'QFB1')
    throw new Error('Unsupported backup');
  const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(4, 16));
  decipher.setAAD(Buffer.from('qeemah-backup-v1'));
  decipher.setAuthTag(data.subarray(16, 32));
  const plain = Buffer.concat([
    decipher.update(data.subarray(32)),
    decipher.final(),
  ]);
  const stamp = Date.now(),
    database = 'qeemah_restore_' + stamp,
    volume = 'qeemah-restore-' + stamp,
    container = volume + '-minio';
  mkdirSync('.cache/backups', { recursive: true });
  const folder = mkdtempSync(resolve('.cache/backups/restore-'));
  const docker = (args: string[], input?: Buffer) =>
    execFileSync('docker', args, { input, maxBuffer: 512 * 1024 * 1024 });
  const compose = (args: string[], input?: Buffer) =>
    docker(['compose', ...args], input);
  let restored: PrismaClient | undefined,
    dbCreated = false,
    volumeCreated = false,
    containerCreated = false,
    identityVolumeCreated = false,
    identityContainerCreated = false;
  try {
    const names = execFileSync('tar', ['-tf', '-'], { input: plain })
      .toString()
      .split('\n')
      .filter(Boolean);
    if (names.some((n) => n.startsWith('/') || n.split('/').includes('..')))
      throw new Error('Unsafe backup archive');
    execFileSync('tar', ['-C', folder, '-xf', '-'], { input: plain });
    const manifest = JSON.parse(
      readFileSync(join(folder, 'manifest.json'), 'utf8'),
    );
    for (const f of manifest.files) {
      if (
        ![
          'database.dump',
          'minio.tar',
          'objectstore.tar',
          'keycloak.tar',
        ].includes(f.name)
      )
        throw new Error('Unexpected manifest entry');
      if (
        createHash('sha256')
          .update(readFileSync(join(folder, f.name)))
          .digest('hex') !== f.sha256
      )
        throw new Error('Backup hash mismatch');
    }
    compose(['exec', '-T', 'postgres', 'createdb', '-U', 'qeemah', database]);
    dbCreated = true;
    compose(
      [
        'exec',
        '-T',
        'postgres',
        'pg_restore',
        '-U',
        'qeemah',
        '-d',
        database,
        '--no-owner',
        '--no-privileges',
      ],
      readFileSync(join(folder, 'database.dump')),
    );
    docker(['volume', 'create', volume]);
    volumeCreated = true;
    docker(
      [
        'run',
        '--rm',
        '--network',
        'none',
        '-i',
        '-v',
        volume + ':/data',
        '--entrypoint',
        'tar',
        'qeemahflow-postgres',
        '-C',
        '/data',
        '-xf',
        '-',
      ],
      readFileSync(
        join(folder, manifest.storageEngine ? 'objectstore.tar' : 'minio.tar'),
      ),
    );
    const envPath = join(folder, 'minio.env');
    writeFileSync(
      envPath,
      manifest.storageEngine
        ? `AWS_ACCESS_KEY_ID=${process.env.S3_ACCESS_KEY}\nAWS_SECRET_ACCESS_KEY=${process.env.S3_SECRET_KEY}\n`
        : `MINIO_ROOT_USER=${process.env.S3_ACCESS_KEY}\nMINIO_ROOT_PASSWORD=${process.env.S3_SECRET_KEY}\n`,
      { mode: 0o600 },
    );
    docker([
      'run',
      '-d',
      '--name',
      container,
      '--env-file',
      envPath,
      '-v',
      volume + ':/data',
      '-p',
      ...(manifest.storageEngine
        ? [
            '127.0.0.1::8333',
            'chrislusf/seaweedfs:4.46',
            'mini',
            '-dir=/data',
            '-admin.ui=false',
            '-webdav=false',
            '-master.telemetry=false',
            '-s3.port.iceberg=0',
            '-s3.port.lance=0',
          ]
        : [
            '127.0.0.1::9000',
            'minio/minio:RELEASE.2025-09-07T16-13-09Z',
            'server',
            '/data',
          ]),
    ]);
    containerCreated = true;
    console.log('Restored object container started');
    const binding = docker([
      'port',
      container,
      manifest.storageEngine ? '8333' : '9000',
    ])
      .toString()
      .trim();
    const endpoint = 'http://' + binding;
    let ready = false;
    for (let i = 0; i < 40; i++) {
      try {
        if (
          [200, 403].includes(
            (
              await fetch(
                endpoint +
                  (manifest.storageEngine ? '/' : '/minio/health/live'),
                { signal: AbortSignal.timeout(2000) },
              )
            ).status,
          )
        ) {
          ready = true;
          break;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 500));
    }
    if (!ready) throw new Error('Restored object store failed readiness');
    console.log('Storage ready');
    process.env.S3_ENDPOINT = endpoint;
    const { getObject } = await import('../apps/api/src/storage');
    console.log('Storage module loaded');
    const url = new URL(process.env.DATABASE_URL!);
    url.pathname = '/' + database;
    restored = new PrismaClient({
      datasources: { db: { url: url.toString() } },
    });
    console.log('Checking database');
    const events = await restored.auditEvent.findMany({
      orderBy: { sequence: 'asc' },
    });
    let previous = 'GENESIS';
    for (const e of events) {
      const { id: _id, sequence: _sequence, hash: storedHash, ...event } = e;
      if (
        event.previousHash !== previous ||
        hash({ ...event, createdAt: event.createdAt.toISOString() }) !==
          storedHash
      )
        throw new Error('Restored audit chain mismatch');
      previous = storedHash;
    }
    const documents = await restored.document.findMany({
      where: {
        deletedAt: null,
        status: { in: ['NEEDS_HUMAN_REVIEW', 'VALID', 'UPLOADED'] },
      },
      take: 20,
    });
    if (!documents.length) throw new Error('No restored evidence to verify');
    for (const d of documents) {
      const bytes = await getObject(d.objectKey);
      if (createHash('sha256').update(bytes).digest('hex') !== d.sha256)
        throw new Error('Restored evidence hash mismatch');
    }
    const identityVolume = volume + '-identity';
    const identityContainer = container + '-identity';
    docker(['volume', 'create', identityVolume]);
    identityVolumeCreated = true;
    docker(
      [
        'run',
        '--rm',
        '--network',
        'none',
        '-i',
        '-v',
        identityVolume + ':/data',
        '--entrypoint',
        'tar',
        'qeemahflow-postgres',
        '-C',
        '/data',
        '-xf',
        '-',
      ],
      readFileSync(join(folder, 'keycloak.tar')),
    );
    docker([
      'run',
      '-d',
      '--name',
      identityContainer,
      '-v',
      identityVolume + ':/opt/keycloak/data',
      '-p',
      '127.0.0.1::8080',
      manifest.identityImage || 'quay.io/keycloak/keycloak:26.4',
      'start-dev',
    ]);
    identityContainerCreated = true;
    const identityEndpoint =
      'http://' + docker(['port', identityContainer, '8080']).toString().trim();
    let identityReady = false;
    for (let attempt = 0; attempt < 60; attempt++) {
      try {
        const response = await fetch(
          identityEndpoint + '/realms/qeemah/.well-known/openid-configuration',
          { signal: AbortSignal.timeout(2000) },
        );
        if (
          response.ok &&
          (await response.json()).issuer.includes('/realms/qeemah')
        ) {
          identityReady = true;
          break;
        }
      } catch {}
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    if (!identityReady) throw new Error('Restored identity realm did not boot');
    const report = {
      testedAt: new Date().toISOString(),
      archiveAuthenticated: true,
      manifestHashesValid: true,
      restoredDatabase: database,
      cases: await restored.icvCase.count(),
      auditEvents: events.length,
      auditChainValid: true,
      objectsDecryptedAndHashChecked: documents.length,
      identityVolumeArchiveHashVerified: true,
      identityServerRestoreBootTested: true,
      isolatedRestore: true,
    };
    writeFileSync(
      'docs/testing/backup-restore-report.json',
      JSON.stringify(report, null, 2) + '\n',
    );
    console.log(JSON.stringify(report));
  } finally {
    await restored?.$disconnect();
    if (identityContainerCreated) docker(['rm', '-f', container + '-identity']);
    if (identityVolumeCreated) docker(['volume', 'rm', volume + '-identity']);
    if (containerCreated) docker(['rm', '-f', container]);
    if (volumeCreated) docker(['volume', 'rm', volume]);
    if (dbCreated)
      compose(['exec', '-T', 'postgres', 'dropdb', '-U', 'qeemah', database]);
    rmSync(folder, { recursive: true, force: true });
  }
}
const keepAlive = setInterval(() => {}, 1000);
main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => clearInterval(keepAlive));
