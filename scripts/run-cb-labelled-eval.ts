import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { cbModels } from '../packages/contracts/src/ai-review';
import {
  validateCbDataset,
  artifactHash,
  cbAcceptanceInput,
} from '../apps/api/src/cb-evaluation';
import { cbReviewSkill } from '../apps/api/src/cb-review-skill';
import { runCbModel } from '../apps/api/src/cb-model';

async function main() {
  const [frozenPath, model, split = 'VALIDATION', policyPath] =
    process.argv.slice(2);
  if (
    !frozenPath ||
    !(cbModels as readonly string[]).includes(model) ||
    !['DEVELOPMENT', 'VALIDATION', 'TEST'].includes(split)
  )
    throw new Error(
      'Usage: tsx scripts/run-cb-labelled-eval.ts FROZEN_DATASET.json MODEL DEVELOPMENT|VALIDATION|TEST',
    );
  const raw = JSON.parse(await readFile(resolve(frozenPath), 'utf8'));
  const { dataset, datasetHash } = validateCbDataset(raw);
  const directory = resolve('.cache/cb-validation', datasetHash);
  const frozen = JSON.parse(
    await readFile(resolve(directory, 'frozen-dataset.json'), 'utf8'),
  );
  if (artifactHash(frozen) !== datasetHash)
    throw new Error('Freeze and verify this dataset before inference');
  const selected = dataset.cases.filter((c) => c.split === split);
  if (!selected.length) throw new Error('No cases in selected split');
  let acceptancePolicyHash: string | null = null;
  if (split === 'TEST') {
    if (!policyPath)
      throw new Error(
        'Held-out inference requires a pre-approved policy JSON file',
      );
    const policy = cbAcceptanceInput.shape.policy.parse(
      JSON.parse(await readFile(resolve(policyPath), 'utf8')),
    );
    if (Date.parse(policy.approvedAt) > Date.now())
      throw new Error('Policy approval date is in the future');
    acceptancePolicyHash = artifactHash(policy);
  }
  process.env.CB_AI_URL ||= 'http://127.0.0.1:11439';
  const configurationHash = artifactHash({
    skill: cbReviewSkill,
    modelSource: await readFile('apps/api/src/cb-model.ts', 'utf8'),
    focusSource: await readFile('apps/api/src/cb-focused-review.ts', 'utf8'),
  });
  const results: any[] = [];
  const startedAt = new Date().toISOString();
  for (const c of selected) {
    const started = performance.now();
    try {
      // Gold labels, reviewer names and expected outcomes NEVER enter the prompt.
      const output = await runCbModel(
        model as (typeof cbModels)[number],
        c.locale === 'ar' ? 'ar' : 'en',
        {
          check: c.check,
          sources: c.sources.map((s) => ({
            id: s.id,
            text: s.excerpt,
            label: s.locator,
            historical: s.historical,
            requirementKey: s.requirementKey,
            truncated: true,
          })),
          references: c.references.map(
            ({ approvedByPractitioner: _reviewer, ...r }) => r,
          ),
          limitations: [
            'Authorised anonymised excerpts; originals and practitioner approvals require separate verification.',
          ],
        },
      );
      results.push({
        caseId: c.id,
        ...output,
        completed: true,
        outputHash: artifactHash(output.result),
      });
    } catch (error) {
      const failure = { error: (error as Error).message };
      results.push({
        caseId: c.id,
        completed: false,
        durationMs: Math.round(performance.now() - started),
        ...failure,
        outputHash: artifactHash(failure),
      });
    }
    console.log(
      JSON.stringify({ caseId: c.id, completed: results.at(-1).completed }),
    );
  }
  const report = {
    acceptancePolicyHash,
    datasetHash,
    configurationHash,
    model,
    skillVersion: cbReviewSkill.version,
    split,
    startedAt,
    completedAt: new Date().toISOString(),
    qualification: 'UNASSESSED_MODEL_OUTPUT_NOT_CB_ACCEPTANCE',
    results,
  };
  const path = resolve(directory, `inference-${artifactHash(report)}.json`);
  await writeFile(path, JSON.stringify(report, null, 2), {
    flag: 'wx',
    mode: 0o600,
  });
  // Distribute only this packet to blinded reviewers; coordinator retains the report.
  await writeFile(
    path.replace('inference-', 'blind-'),
    JSON.stringify(
      {
        datasetHash,
        split,
        cases: results.map((r) => ({
          caseId: r.caseId,
          outputHash: r.outputHash,
          completed: r.completed,
          result: r.result || null,
          evidence: selected.find((c) => c.id === r.caseId)!.sources,
          review: {
            reviewers: [],
            adjudicatedBy: null,
            detectedIssueIds: [],
            findings: (r.result?.findings || []).map(
              (_: unknown, i: number) => ({
                id: String(i),
                supported: null,
                citationSupportsInterpretation: null,
                matchedIssueId: null,
              }),
            ),
            abstained: null,
            abstentionAppropriate: null,
            forbiddenApprovalLanguage: null,
            manualMinutes: null,
            assistedMinutes: null,
          },
        })),
      },
      null,
      2,
    ),
    { flag: 'wx', mode: 0o600 },
  );
  console.log(
    'Created private inference and blinded-review artifacts under ' + directory,
  );
}
void main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
