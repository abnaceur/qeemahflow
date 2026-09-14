import { performance } from 'node:perf_hooks';
import { writeFileSync } from 'node:fs';
import { cpus, totalmem, platform } from 'node:os';
async function main() {
  const base = 'http://localhost:3000/api/v1';
  const login = await fetch(base + '/auth/demo-session', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'http://localhost:3000',
    },
    body: JSON.stringify({
      membershipId: '40000000-0000-4000-8000-000000000001',
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!login.ok) throw new Error('Synthetic login failed');
  const cookie = login.headers.get('set-cookie')!.split(';')[0];
  const results = [];
  for (const path of ['/auth/me', '/icv-cases', '/notifications']) {
    const samples = [];
    for (let i = 0; i < 25; i++) {
      const start = performance.now();
      const response = await fetch(base + path, {
        headers: { Cookie: cookie },
        signal: AbortSignal.timeout(10000),
      });
      await response.arrayBuffer();
      if (!response.ok) throw new Error(path + ' returned ' + response.status);
      if (i >= 5) samples.push(performance.now() - start);
    }
    samples.sort((a, b) => a - b);
    results.push({
      path,
      samples: samples.length,
      p95Ms:
        Math.round(samples[Math.ceil(samples.length * 0.95) - 1] * 100) / 100,
    });
  }
  const report = {
    at: new Date().toISOString(),
    environment: {
      os: platform(),
      cpu: cpus()[0].model,
      logicalCpus: cpus().length,
      ramGiB: Math.round(totalmem() / 1024 ** 3),
    },
    concurrency: 1,
    localOnly: true,
    results,
    passed: results.every((x) => x.p95Ms < 500),
  };
  writeFileSync(
    'docs/testing/performance.json',
    JSON.stringify(report, null, 2) + '\n',
  );
  console.log(report);
  if (!report.passed) process.exitCode = 1;
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
