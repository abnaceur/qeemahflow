import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { request } from '@playwright/test';

const file = 'video/qeemahflow-stakeholder-presentation.mp4';
const media = JSON.parse(
  execFileSync(
    'ffprobe',
    [
      '-v',
      'error',
      '-show_format',
      '-show_streams',
      '-show_chapters',
      '-of',
      'json',
      file,
    ],
    { encoding: 'utf8' },
  ),
);
assert(
  media.streams.some(
    (s) => s.codec_name === 'h264' && s.width === 1920 && s.height === 1080,
  ),
);
assert(media.streams.some((s) => s.codec_name === 'aac'));
assert(
  media.streams.some((s) => s.codec_name === 'mov_text'),
  'Embedded English subtitles missing',
);
assert.equal(
  media.chapters.length,
  13,
  'Introduction, 11 parts and conclusion',
);
execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'null', '-'], {
  stdio: 'pipe',
});
const edit = JSON.parse(readFileSync('video/.stakeholder-narration/edit.json'));
assert.equal(edit.length, 15);
assert.deepEqual(
  edit.map((s) => s.index),
  [0, 1, 2, 8, 3, 4, 5, 6, 7, 13, 14, 9, 10, 11, 12],
);
for (const scene of edit) {
  assert(
    scene.start + 0.35 + scene.voiceSeconds < scene.end,
    'Narration is cut',
  );
  assert(!/\bdemo(?:nstration)?\b/i.test(scene.narration));
}
const result = JSON.parse(
  readFileSync('video/stakeholder-presentation-result.json'),
);
assert.equal(result.aiReview.execution, 'MODEL');
assert.equal(result.aiReview.status, 'COMPLETED');
assert(result.aiReview.modelDigest);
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
const response = await r.get(`/api/v1/icv-cases/${result.caseId}`);
assert(response.ok());
const c = await response.json();
assert.equal(c.entity.name, 'Al Noor Technical Services LLC');
assert.equal(c.calculations.length, 0);
assert.equal(c.certificates.length, 0);
assert.notEqual(c.status, 'CERTIFIED');
assert(c.fields.length >= 31);
assert(c.fields.every((f) => f.status === 'APPROVED'));
assert(c.queries.some((q) => q.status === 'RESOLVED'));
const download = await r.get(
  `/api/v1/documents/${result.certificate.documentId}/download`,
);
assert(download.ok());
const pdf = readFileSync('video/stakeholder-certificate.pdf');
assert.deepEqual(await download.body(), pdf);
const pdfText = execFileSync(
  'pdftotext',
  ['video/stakeholder-certificate.pdf', '-'],
  { encoding: 'utf8' },
);
assert(pdfText.includes('Al Noor Technical Services LLC'));
assert(pdfText.includes('45.6200%'));
assert(pdfText.includes('DEMO'));
assert(!/141473|CN-1466635|QUICK NET COMPUTERS/.test(pdfText));
await r.dispose();
const report = {
  verifiedAt: new Date().toISOString(),
  file,
  seconds: Number(media.format.duration),
  bytes: Number(media.format.size),
  resolution: '1920x1080',
  videoCodec: 'H.264',
  audioCodec: 'AAC',
  chapters: media.chapters.length,
  scenes: edit.length,
  voice: 'en-US-AvaNeural — American female synthetic narration',
  sha256: createHash('sha256').update(readFileSync(file)).digest('hex'),
  fullDecodePassed: true,
  narrationUncut: true,
  caseId: c.id,
  caseStatus: c.status,
  aiReview: result.aiReview,
  workbookParity: parity,
  companyDownloadedExactCertificateBytes: true,
  certificateWatermarked: true,
  officialCertificateCount: c.certificates.length,
  failedPreparationChecks: c.validation?.findings
    ?.filter((f) => f.outcome === 'FAIL')
    .map((f) => f.id),
};
writeFileSync(
  'video/stakeholder-verification.json',
  JSON.stringify(report, null, 2) + '\n',
);
console.log(JSON.stringify(report, null, 2));
