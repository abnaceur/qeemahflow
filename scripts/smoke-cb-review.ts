import { request } from '@playwright/test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { cbModels } from '../packages/contracts/src/ai-review';

// Real inference smoke test against the local fictional-data deployment only.
// Real uploaded fictional evidence tests the async lifecycle, not CB accuracy.
async function main() {
  const model = process.argv[2] || 'qwen3.5:4b';
  assert.ok(
    (cbModels as readonly string[]).includes(model),
    'Unsupported model',
  );
  const api = await request.newContext({
    baseURL: 'http://localhost:3000',
    extraHTTPHeaders: { Origin: 'http://localhost:3000' },
  });
  const post = async (path: string, data: unknown) => {
    const response = await api.post('/api/v1' + path, { data });
    assert.equal(response.status(), 201, await response.text());
    return response.json();
  };
  const login = (n: number) =>
    post('/auth/demo-session', {
      membershipId: `40000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    });
  let caseId: string | undefined;
  try {
    await login(1);
    const actor = await (await api.get('/api/v1/auth/me')).json();
    assert.equal(
      actor.demo,
      true,
      'Only the local demo environment is allowed',
    );
    const entity = await post('/entities', {
      name: 'SYNTHETIC AI LIFECYCLE TEST ' + randomUUID(),
      licence: randomUUID(),
      emirate: 'Dubai',
      legalForm: 'LLC',
      companyType: 'SERVICE_PROVIDER',
      representative: 'Synthetic Test Owner',
    });
    const c = await post('/icv-cases', {
      entityId: entity.id,
      periodStart: '2025-01-01',
      periodEnd: '2025-12-31',
    });
    caseId = c.id;
    const upload = await api.post(`/api/v1/icv-cases/${c.id}/documents`, {
      multipart: {
        requirementKey: 'afs',
        file: {
          name: 'SYNTHETIC-AI-ONLY.csv',
          mimeType: 'text/csv',
          buffer: Buffer.from(
            'field,value\nafs.entity_name,Different Synthetic Company LLC\nafs.period_end,2025-12-31\nafs.revenue,1000000\n',
          ),
        },
      },
    });
    assert.equal(upload.status(), 201, await upload.text());
    const extractionDeadline = Date.now() + 60000;
    let extracted = false;
    while (Date.now() < extractionDeadline) {
      const detail = await (await api.get(`/api/v1/icv-cases/${c.id}`)).json();
      if (
        detail.documents.some(
          (d: any) => d.status === 'NEEDS_HUMAN_REVIEW' || d.status === 'VALID',
        )
      ) {
        extracted = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
    assert.ok(extracted, 'Uploaded evidence did not finish extraction');
    const grant = await post(`/icv-cases/${c.id}/engagements`, {
      cbTenantId: '10000000-0000-4000-8000-000000000003',
      purpose: 'Synthetic local inference lifecycle smoke test only.',
      days: 1,
      consent: true,
    });
    await login(4);
    assert.equal(
      (
        await api.patch(`/api/v1/engagements/${grant.id}`, {
          data: { status: 'ACTIVE' },
        })
      ).status(),
      200,
    );
    const before = await (await api.get(`/api/v1/icv-cases/${c.id}`)).json();
    const started = await post(`/icv-cases/${c.id}/ai-reviews`, {
      model,
      locale: 'en',
    });
    assert.equal(started.status, 'RUNNING');
    console.log(
      JSON.stringify({ caseId, runId: started.id, status: started.status }),
    );
    const deadline = Date.now() + 310000;
    let run: any;
    while (Date.now() < deadline) {
      const response = await api.get(`/api/v1/icv-cases/${c.id}/ai-reviews`);
      assert.equal(response.status(), 200);
      run = (await response.json()).runs.find((r: any) => r.id === started.id);
      if (run?.status !== 'RUNNING' || run.interrupted) break;
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
    const after = await (await api.get(`/api/v1/icv-cases/${c.id}`)).json();
    assert.equal(
      after.status,
      before.status,
      'AI must not advance the case status',
    );
    assert.equal(
      after.queries.length,
      0,
      'AI must not publish company queries',
    );
    console.log(
      JSON.stringify({
        caseId,
        model,
        status: run?.status,
        modelDigest: run?.modelDigest,
        durationMs: run?.durationMs,
        findings: run?.result?.findings?.length,
        error: run?.error,
        unchangedCaseStatus: true,
        automaticQueries: 0,
        qualification: 'SYNTHETIC_UPLOADED_EVIDENCE_LIFECYCLE_NOT_CB_ACCURACY',
      }),
    );
    assert.equal(
      run?.status,
      'COMPLETED',
      'Real inference did not complete successfully',
    );
    assert.ok(run.modelDigest);
    assert.equal(run.result.execution, 'MODEL');
    const identityFinding = run.result.findings.find(
      (f: any) => f.category === 'DOCUMENT_MISMATCH',
    );
    assert.ok(identityFinding, 'Seeded identity discrepancy was not found');
    assert.ok(
      identityFinding.citations.some((citation: any) =>
        citation.quote.includes(entity.name),
      ),
      'Expected company name missing from citations',
    );
    assert.ok(
      identityFinding.citations.some((citation: any) =>
        citation.quote.includes('Different Synthetic Company LLC'),
      ),
      'Submitted company name missing from citations',
    );
    assert.equal(run.stale, false);
  } finally {
    await api.dispose();
  }
}
void main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
