import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { randomInt } from 'node:crypto';
import { resolve } from 'node:path';
import { cbModels } from '../packages/contracts/src/ai-review';
import { cbReviewSkill } from '../apps/api/src/cb-review-skill';

async function main() {
  const directory = resolve(
    '.cache/cb-review-evaluation',
    cbReviewSkill.version.replaceAll('/', '-'),
  );
  const reports = await Promise.all(
    cbModels.map((model) =>
      readFile(
        resolve(directory, model.replaceAll(':', '-') + '.json'),
        'utf8',
      ).then(JSON.parse),
    ),
  );
  if (randomInt(2)) reports.reverse();
  const fixture = JSON.parse(
    await readFile('fixtures/synthetic/cb-review-eval.json', 'utf8'),
  );
  if (reports.some((report) => report.results.length !== fixture.cases.length))
    throw new Error(
      'Complete both candidate runs before constructing the blind pack',
    );
  const assignments: Record<string, string> = {};
  const candidates = reports.map((report, index) => {
    const candidate = String.fromCharCode(65 + index);
    assignments[candidate] = report.results[0]?.model;
    return {
      candidate,
      cases: report.results.map((entry: any) => ({
        caseId: entry.caseId,
        locale: entry.locale,
        result: entry.result ?? null,
        inferenceSucceeded: entry.groundedSchemaValid,
        review: {
          reviewerName: null,
          factuallySupported: null,
          citationsCorrect: null,
          severityAppropriate: null,
          missedCriticalIssues: [],
          falseAlarms: [],
          usefulForCB: null,
          manualReviewMinutes: null,
          assistedReviewMinutes: null,
          notes: '',
        },
      })),
    };
  });
  await mkdir(directory, { recursive: true });
  await writeFile(
    resolve(directory, 'reviewer-pack.json'),
    JSON.stringify(
      {
        qualification: 'SYNTHETIC_ONLY_NOT_CB_ACCEPTANCE',
        instructions:
          'Assess the supplied evidence before reading candidate outputs. Do not infer accuracy from a completed response. Record missing critical issues, false alarms, citation errors and useful feedback. Timing values must be observed, not estimated.',
        evidence: fixture.cases.map((c: any) => ({
          caseId: c.id,
          locale: c.locale,
          context: c.context,
        })),
        candidates,
      },
      null,
      2,
    ),
  );
  await writeFile(
    resolve(directory, 'coordinator-key.json'),
    JSON.stringify(assignments, null, 2),
    { mode: 0o600 },
  );
  console.log(
    'Created blinded reviewer-pack.json and separate coordinator-key.json. Do not give the key to blinded reviewers.',
  );
}
void main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
