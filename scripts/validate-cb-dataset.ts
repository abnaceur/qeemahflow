import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  validateCbDataset,
  evaluateCbAcceptance,
  artifactHash,
  cbDataset,
  cbAcceptanceInput,
} from '../apps/api/src/cb-evaluation';
import { z } from 'zod';

async function main() {
  const [command, datasetPath, assessmentPath, inferencePath] =
    process.argv.slice(2);
  if (command === 'hash' && datasetPath) {
    console.log(
      artifactHash(JSON.parse(await readFile(resolve(datasetPath), 'utf8'))),
    );
    return;
  }
  if (command === 'schemas') {
    const directory = resolve('docs/templates');
    await mkdir(directory, { recursive: true });
    for (const [name, schema] of [
      ['cb-dataset', cbDataset],
      ['cb-acceptance', cbAcceptanceInput],
    ] as const)
      await writeFile(
        resolve(directory, `${name}.schema.json`),
        JSON.stringify(z.toJSONSchema(schema), null, 2) + '\n',
      );
    console.log(
      'Generated CB dataset and acceptance schemas in docs/templates',
    );
    return;
  }
  if (!['check', 'freeze', 'assess'].includes(command) || !datasetPath)
    throw new Error(
      'Usage: tsx scripts/validate-cb-dataset.ts check|freeze|assess PRIVATE_DATASET.json [ADJUDICATED_ASSESSMENT.json]',
    );
  const raw = JSON.parse(await readFile(resolve(datasetPath), 'utf8'));
  const checked = validateCbDataset(raw);
  if (command === 'check') {
    console.log(
      JSON.stringify({
        datasetHash: checked.datasetHash,
        cases: checked.dataset.cases.length,
        identityVerification: checked.identityVerification,
      }),
    );
    return;
  }
  const directory = resolve('.cache/cb-validation', checked.datasetHash);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  if (command === 'freeze') {
    await writeFile(
      resolve(directory, 'frozen-dataset.json'),
      JSON.stringify(checked.dataset, null, 2),
      { flag: 'wx', mode: 0o600 },
    );
    console.log(
      'Frozen dataset created; existing snapshots are never overwritten. Hash: ' +
        checked.datasetHash,
    );
    return;
  }
  if (!assessmentPath || !inferencePath)
    throw new Error(
      'Adjudicated assessment and original inference artifact files are required',
    );
  const frozen = JSON.parse(
    await readFile(resolve(directory, 'frozen-dataset.json'), 'utf8'),
  );
  if (artifactHash(frozen) !== checked.datasetHash)
    throw new Error('Frozen dataset integrity failed');
  const assessment = cbAcceptanceInput.parse(
    JSON.parse(await readFile(resolve(assessmentPath), 'utf8')),
  );
  const inference = JSON.parse(await readFile(resolve(inferencePath), 'utf8'));
  if (
    artifactHash(inference) !== assessment.inferenceArtifactHash ||
    inference.datasetHash !== checked.datasetHash ||
    inference.configurationHash !== assessment.configurationHash ||
    inference.skillVersion !== assessment.skillVersion ||
    inference.split !== 'TEST' ||
    artifactHash(assessment.policy) !== inference.acceptancePolicyHash
  )
    throw new Error(
      'Assessment does not match the held-out inference artifact',
    );
  if (
    !Number.isFinite(Date.parse(assessment.policy?.approvedAt)) ||
    !Number.isFinite(Date.parse(inference.startedAt)) ||
    Date.parse(assessment.policy.approvedAt) > Date.parse(inference.startedAt)
  )
    throw new Error(
      'Acceptance policy must be approved before held-out inference',
    );
  if (
    !inference.results.some(
      (r: any) => r.modelDigest === assessment.modelDigest,
    ) ||
    inference.results.some(
      (r: any) => r.modelDigest && r.modelDigest !== assessment.modelDigest,
    )
  )
    throw new Error('Model digest differs from recorded inference');
  for (const r of assessment.results || []) {
    const actual = inference.results.find(
      (entry: any) => entry.caseId === r.caseId,
    );
    if (
      !actual ||
      actual.outputHash !== r.outputHash ||
      actual.completed !== r.completed ||
      actual.durationMs !== r.durationMs
    )
      throw new Error('Assessment output or timing differs from inference');
    const findings = actual.result?.findings || [];
    if (
      r.findings.length !== findings.length ||
      r.findings.some(
        (f: any) => !/^\d+$/.test(f.id) || !findings[Number(f.id)],
      )
    )
      throw new Error(
        'Every generated finding must be assessed by its zero-based index',
      );
    if (r.abstained !== (actual.result?.assessment === 'INSUFFICIENT_EVIDENCE'))
      throw new Error('Abstention differs from recorded output');
  }
  const report = evaluateCbAcceptance(frozen, assessment);
  await writeFile(
    resolve(directory, `assessment-${artifactHash(assessment)}.json`),
    JSON.stringify(report, null, 2),
    { flag: 'wx', mode: 0o600 },
  );
  console.log(JSON.stringify(report, null, 2));
  if (report.status === 'BLOCKED') process.exitCode = 2;
}
void main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
