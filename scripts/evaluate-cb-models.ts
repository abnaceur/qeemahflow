import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { cbModels } from '../packages/contracts/src/ai-review';
import { cbReviewSkill } from '../apps/api/src/cb-review-skill';
import { runCbModel } from '../apps/api/src/cb-model';

// Never label these engineering fixtures as practitioner-labelled gold data.
async function main() {
  process.env.CB_AI_URL ||= 'http://127.0.0.1:11439';
  const fixture = JSON.parse(
    await readFile(resolve('fixtures/synthetic/cb-review-eval.json'), 'utf8'),
  );
  const selected = process.argv[2]
    ? cbModels.filter((model) => model === process.argv[2])
    : [...cbModels];
  if (!selected.length) throw new Error('Choose a supported local model');
  const results: any[] = [];
  const outputDirectory = resolve(
    '.cache/cb-review-evaluation',
    cbReviewSkill.version.replaceAll('/', '-'),
  );
  await mkdir(outputDirectory, { recursive: true });
  for (const model of selected)
    for (const testCase of fixture.cases) {
      const started = Date.now();
      try {
        const output = await runCbModel(model, testCase.locale, {
          ...testCase.context,
          check: testCase.check || 'IDENTITY',
        });
        const expectedMatches = testCase.expected.map((expected: any) =>
          output.result.findings.some(
            (f) =>
              f.category === expected.category &&
              expected.sourceIds.every((id: string) =>
                f.citations.some((c) => c.sourceId === id),
              ) &&
              (testCase.expectedQuoteTerms || []).every((term: string) =>
                f.citations.some((c) => c.quote.includes(term)),
              ),
          ),
        );
        results.push({
          model,
          caseId: testCase.id,
          locale: testCase.locale,
          ...output,
          groundedSchemaValid: true,
          expectedMatches,
          expectedAssessmentMatches: testCase.expectedAssessment
            ? output.result.assessment === testCase.expectedAssessment
            : output.result.assessment === 'REVIEW_REQUIRED',
          missedCritical: testCase.expected.filter(
            (e: any, i: number) => e.critical && !expectedMatches[i],
          ).length,
          extraFindingsRequiringHumanAssessment: output.result.findings.filter(
            (f) =>
              !testCase.expected.some(
                (e: any) =>
                  e.category === f.category &&
                  e.sourceIds.every((id: string) =>
                    f.citations.some((c) => c.sourceId === id),
                  ) &&
                  (testCase.expectedQuoteTerms || []).every((term: string) =>
                    f.citations.some((c) => c.quote.includes(term)),
                  ),
              ),
          ).length,
        });
      } catch (e) {
        results.push({
          model,
          caseId: testCase.id,
          locale: testCase.locale,
          groundedSchemaValid: false,
          error: (e as Error).message,
          durationMs: Date.now() - started,
          missedCritical: testCase.expected.filter((e: any) => e.critical)
            .length,
        });
      }
      console.log(
        JSON.stringify({
          model,
          caseId: testCase.id,
          valid: results.at(-1).groundedSchemaValid,
          durationMs: results.at(-1).durationMs,
          missedCritical: results.at(-1).missedCritical,
        }),
      );
      await writeFile(
        resolve(outputDirectory, model.replaceAll(':', '-') + '.json'),
        JSON.stringify(
          {
            qualification: fixture.qualification,
            skillVersion: cbReviewSkill.version,
            createdAt: new Date().toISOString(),
            cbAccuracy: null,
            timeSaved: null,
            note: 'Category/source matching is a synthetic regression signal, not semantic correctness. Extra findings need independent human assessment. No CB-labelled corpus or timing baseline supplied.',
            results: results.filter((r) => r.model === model),
          },
          null,
          2,
        ),
      );
    }
}
void main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
