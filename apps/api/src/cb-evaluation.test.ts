import { describe, it, expect } from 'vitest';
import {
  validateCbDataset,
  evaluateCbAcceptance,
  artifactHash,
} from './cb-evaluation';

// Fictional unit-test labels only. Never distributed as genuine CB-labelled data.
const sha = 'a'.repeat(64),
  now = '2026-09-10T00:00:00.000Z';
function fixture(): any {
  return {
    id: 'UNIT-TEST-ONLY',
    qualification: 'CB_LABELLED_CANDIDATE',
    permission: {
      authorisedBy: 'UNIT-TEST',
      authorisedAt: now,
      anonymised: true,
      localUseAllowed: true,
    },
    cases: [
      {
        id: 'case1',
        companyGroup: 'group1',
        split: 'TEST',
        locale: 'en',
        companyType: 'SERVICE_PROVIDER',
        check: 'IDENTITY',
        tags: ['CONFLICT'],
        sources: [
          {
            id: 'doc',
            sha256: sha,
            excerpt: 'Company Example LLC.',
            locator: 'page 1',
          },
        ],
        issues: [
          {
            id: 'issue1',
            critical: true,
            evidence: [
              { sourceId: 'doc', locator: 'page 1', quote: 'Example LLC' },
            ],
            ruleReference: null,
          },
        ],
        labels: [
          { reviewerId: 'FAKE-UNIT-A', issueIds: ['issue1'], reviewedAt: now },
          { reviewerId: 'FAKE-UNIT-B', issueIds: ['issue1'], reviewedAt: now },
        ],
        adjudication: null,
      },
    ],
  };
}
function assessment(dataset: any): any {
  return {
    inferenceArtifactHash: sha,
    datasetHash: validateCbDataset(dataset).datasetHash,
    modelDigest: sha,
    skillVersion: 'test-only',
    configurationHash: sha,
    policy: {
      approvedByCB: 'FAKE-UNIT',
      approvedAt: now,
      minimumTestCases: 10,
      minimumCriticalIssues: 10,
      minimumCasesPerRequiredSlice: 2,
      minimumRecallLower95: 0.95,
      minimumPrecisionLower95: 0.9,
      maximumFalseAlarmsPerCase: 0.1,
      minimumCompletionRate: 0.99,
      maximumP95Ms: 60000,
    },
    results: [],
  };
}
describe('CB-labelled evaluation qualification gates', () => {
  it('hashes JSON independently of object key order while retaining array order', () => {
    expect(artifactHash({ a: 1, b: { c: 2, d: 3 } })).toBe(
      artifactHash({ b: { d: 3, c: 2 }, a: 1 }),
    );
    expect(artifactHash([1, 2])).not.toBe(artifactHash([2, 1]));
  });
  it('hashes stable parsed snapshots and never authenticates a supplied reviewer identity', () => {
    const a = validateCbDataset(fixture());
    expect(a.datasetHash).toBe(validateCbDataset(a.dataset).datasetHash);
    expect(a.identityVerification).toBe('REQUIRES_EXTERNAL_CB_VERIFICATION');
  });
  it('blocks company and document leakage across splits', () => {
    for (const group of ['group1', 'different']) {
      const d = fixture();
      d.cases.push({
        ...structuredClone(d.cases[0]),
        id: 'case2',
        split: 'DEVELOPMENT',
        companyGroup: group,
      });
      expect(() => validateCbDataset(d)).toThrow(/leakage/);
    }
  });
  it('requires independent labels and adjudication of disagreements', () => {
    const d = fixture();
    d.cases[0].labels[1].reviewerId = 'FAKE-UNIT-A';
    expect(() => validateCbDataset(d)).toThrow(/independent/);
    d.cases[0].labels[1].reviewerId = 'FAKE-UNIT-B';
    d.cases[0].labels[1].issueIds = [];
    expect(() => validateCbDataset(d)).toThrow(/adjudication/);
    d.cases[0].adjudication = {
      reviewerId: 'FAKE-UNIT-C',
      issueIds: ['issue1'],
      reason: 'Unit test adjudication only',
      reviewedAt: now,
    };
    expect(() => validateCbDataset(d)).not.toThrow();
  });
  it('rejects unsupported gold quotations and synthetic datasets', () => {
    const d = fixture();
    d.cases[0].issues[0].evidence[0].quote = 'invented';
    expect(() => validateCbDataset(d)).toThrow(/quote/);
    const synthetic = fixture();
    synthetic.qualification = 'SYNTHETIC';
    expect(() => validateCbDataset(synthetic)).toThrow();
  });
  it('counts missing results as missed critical issues and blocks small/incomplete samples', () => {
    const d = fixture(),
      result = evaluateCbAcceptance(d, assessment(d));
    expect(result.overall.criticalRecall).toBe(0);
    expect(result.overall.completionRate).toBe(0);
    expect(result.status).toBe('BLOCKED');
    expect(result.productionApproved).toBe(false);
    expect(result.blockers).toContain('Missing test results');
  });
  it('does not call one perfect sample accurate and records zero unsupported time-saving claims', () => {
    const d = fixture(),
      a = assessment(d);
    a.results = [
      {
        caseId: 'case1',
        outputHash: sha,
        completed: true,
        durationMs: 30000,
        reviewers: ['R1', 'R2'],
        adjudicatedBy: 'R3',
        detectedIssueIds: ['issue1'],
        findings: [
          {
            id: '0',
            supported: true,
            citationSupportsInterpretation: true,
            matchedIssueId: 'issue1',
          },
        ],
        abstained: false,
        abstentionAppropriate: true,
        forbiddenApprovalLanguage: false,
        manualMinutes: null,
        assistedMinutes: null,
      },
    ];
    const r = evaluateCbAcceptance(d, a);
    expect(r.overall.criticalRecall).toBe(1);
    expect(r.overall.recallLower95).toBeLessThan(0.3);
    expect(r.overall.observedMeanMinutesSaved).toBeNull();
    expect(r.status).toBe('BLOCKED');
    a.results[0].findings[0].citationSupportsInterpretation = false;
    expect(() => evaluateCbAcceptance(d, a)).toThrow(/supported finding/);
  });
});
