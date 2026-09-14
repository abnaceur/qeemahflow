import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { request } from '@playwright/test';
const customer = process.env.CUSTOMER_PRESENTATION === 'true';
const folder = customer
  ? 'video/.customer-narration'
  : 'video/.complete-narration';
const file = customer
  ? 'video/qeemahflow-customer-presentation.mp4'
  : 'video/qeemahflow-complete-demo.mp4';
const media = JSON.parse(
  execFileSync(
    'ffprobe',
    [
      '-v',
      'error',
      '-show_entries',
      'format=duration,size:stream=codec_name,codec_type,width,height',
      '-of',
      'json',
      file,
    ],
    { encoding: 'utf8' },
  ),
);
assert(
  media.streams.some(
    (s) => s.codec_name === 'h264' && s.width === 1440 && s.height === 900,
  ),
);
assert(media.streams.some((s) => s.codec_name === 'aac'));
execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'null', '-'], {
  stdio: 'pipe',
});
const timings = JSON.parse(readFileSync(`${folder}/timings.json`));
const segments = JSON.parse(readFileSync(`${folder}/segments.json`));
if (customer) {
  assert(
    segments.every((s) => !/\bdemo(?:nstration)?\b/i.test(s.narration)),
    'Customer narration contains demo wording',
  );
  const pdf = 'video/customer-certificate.pdf';
  const info = execFileSync('pdfinfo', [pdf], { encoding: 'utf8' });
  assert(/Pages:\s+1\b/.test(info), 'Certificate must be one page');
  const content = execFileSync('pdftotext', [pdf, '-'], { encoding: 'utf8' });
  assert(content.includes('Al Noor Technical Services LLC'));
  assert(content.includes('45.6200%'));
  assert(content.includes('DEMO'));
  assert(
    !/141473|CN-1466635|QUICK NET COMPUTERS|Demo contact 18/.test(content),
    'Real certificate identity leaked into specimen',
  );
}
assert.equal(timings.length, 13);
for (let i = 0; i < timings.length; i++) {
  const duration = Number(
    execFileSync(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'default=nw=1:nk=1',
        `${folder}/${String(i).padStart(2, '0')}.mp3`,
      ],
      { encoding: 'utf8' },
    ),
  );
  assert(duration < segments[i].seconds);
  if (timings[i + 1])
    assert(
      timings[i].start + duration < timings[i + 1].start,
      'Narration overlaps next scene',
    );
}
const result = JSON.parse(
  readFileSync(
    customer
      ? 'video/customer-presentation-result.json'
      : 'video/complete-demo-result.json',
  ),
);
const fixture = JSON.parse(
  readFileSync('demo-assets/al-noor-complete/manifest.json'),
);
const parity = JSON.parse(
  readFileSync('demo-assets/al-noor-complete/workbook-verification.json'),
);
assert(parity.matches);
assert.equal(result.estimate.score, parity.workbookScore);
const r = await request.newContext({
  baseURL: 'http://localhost:3000',
  extraHTTPHeaders: { Origin: 'http://localhost:3000' },
});
await r.post('/api/v1/auth/demo-session', {
  data: { membershipId: '40000000-0000-4000-8000-000000000001' },
});
const c = await (await r.get(`/api/v1/icv-cases/${result.caseId}`)).json();
assert.equal(c.entity.licence, fixture.licence);
assert.equal(
  c.fields.find((f) => f.key === 'licence.number').value,
  fixture.licence,
);
assert.equal(c.calculations.length, 0);
assert.equal(c.certificates.length, 0);
assert.notEqual(c.status, 'CERTIFIED');
const download = await r.get(
  `/api/v1/documents/${result.certificate.documentId}/download`,
);
assert(download.ok());
assert.equal((await download.body()).subarray(0, 5).toString(), '%PDF-');
if (customer)
  assert.deepEqual(
    await download.body(),
    readFileSync('video/customer-certificate.pdf'),
  );
await r.dispose();
const report = {
  verifiedAt: new Date().toISOString(),
  media,
  sha256: createHash('sha256').update(readFileSync(file)).digest('hex'),
  scenes: 13,
  voice: customer
    ? 'en-GB-SoniaNeural — synthetic British female'
    : 'en-GB-RyanNeural — synthetic British male',
  decodePass: true,
  narrationUncutAndNonOverlapping: true,
  caseId: c.id,
  licenceMatchesEvidence: true,
  sampleCertificateDownloadPDF: true,
  officialCalculationCount: 0,
  officialCertificateCount: 0,
  officialCaseStatus: c.status,
  workbookParity: parity,
  failedPreparationChecks: c.validation?.findings
    ?.filter((f) => f.outcome === 'FAIL')
    .map((f) => f.id),
};
writeFileSync(
  customer ? 'video/customer-verification.json' : 'video/verification.json',
  JSON.stringify(report, null, 2) + '\n',
);
console.log(JSON.stringify(report, null, 2));
