import { z } from 'zod';
import { createHash } from 'node:crypto';
import { cbChecks, companyTypes } from '@qeemah/contracts';

const id = z.string().trim().min(1).max(150);
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const source = z
  .object({
    id,
    sha256: digest,
    excerpt: z.string().min(3).max(12000),
    locator: id,
    historical: z.boolean().default(false),
    requirementKey: id.optional(),
  })
  .strict();
const issue = z
  .object({
    id,
    critical: z.boolean(),
    evidence: z
      .array(
        z
          .object({
            sourceId: id,
            locator: id,
            quote: z.string().min(3).max(1000),
          })
          .strict(),
      )
      .min(1),
    ruleReference: z.string().max(300).nullable(),
  })
  .strict();
const label = z
  .object({
    reviewerId: id,
    issueIds: z.array(id),
    reviewedAt: z.iso.datetime(),
  })
  .strict();
export const cbDataset = z
  .object({
    id,
    qualification: z.literal('CB_LABELLED_CANDIDATE'),
    permission: z
      .object({
        authorisedBy: id,
        authorisedAt: z.iso.datetime(),
        anonymised: z.literal(true),
        localUseAllowed: z.literal(true),
      })
      .strict(),
    cases: z
      .array(
        z
          .object({
            id,
            companyGroup: id,
            split: z.enum(['DEVELOPMENT', 'VALIDATION', 'TEST']),
            locale: z.enum(['en', 'ar', 'mixed']),
            companyType: z.enum(companyTypes),
            check: z.enum(cbChecks),
            tags: z
              .array(
                z.enum([
                  'CLEAN',
                  'POOR_SCAN',
                  'REVISION',
                  'INJECTION',
                  'ELIGIBILITY',
                  'CONFLICT',
                ]),
              )
              .min(1),
            sources: z.array(source).min(1),
            references: z
              .array(
                z
                  .object({
                    id,
                    text: z.string().min(10).max(1000),
                    source: z.string().min(3).max(500),
                    checksum: digest,
                    approvedByPractitioner: id,
                  })
                  .strict(),
              )
              .max(4)
              .default([]),
            issues: z.array(issue),
            labels: z.array(label).length(2),
            adjudication: z
              .object({
                reviewerId: id,
                issueIds: z.array(id),
                reason: z.string().min(10),
                reviewedAt: z.iso.datetime(),
              })
              .strict()
              .nullable(),
          })
          .strict(),
      )
      .min(1),
  })
  .strict();

export const artifactHash = (value: unknown) => {
  const sort = (v: any): any =>
    Array.isArray(v)
      ? v.map(sort)
      : v && typeof v === 'object'
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .map((key) => [key, sort(v[key])]),
          )
        : v;
  return createHash('sha256')
    .update(JSON.stringify(sort(JSON.parse(JSON.stringify(value)))))
    .digest('hex');
};
const same = (a: string[], b: string[]) =>
  JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
export function validateCbDataset(raw: unknown) {
  const dataset = cbDataset.parse(raw);
  const ids = new Set<string>();
  const groups = new Map<string, string>();
  const documents = new Map<string, string>();
  for (const c of dataset.cases) {
    if (ids.has(c.id)) throw new Error('Duplicate case ID');
    ids.add(c.id);
    if (groups.has(c.companyGroup) && groups.get(c.companyGroup) !== c.split)
      throw new Error('Company leakage across splits');
    groups.set(c.companyGroup, c.split);
    if (
      new Set(c.sources.map((s) => s.id)).size !== c.sources.length ||
      new Set(c.issues.map((i) => i.id)).size !== c.issues.length
    )
      throw new Error('Duplicate source or issue ID');
    for (const s of c.sources) {
      if (documents.has(s.sha256) && documents.get(s.sha256) !== c.split)
        throw new Error('Document leakage across splits');
      documents.set(s.sha256, c.split);
    }
    for (const i of c.issues)
      if (
        i.evidence.some(
          (e) =>
            !c.sources.some(
              (s) => s.id === e.sourceId && s.excerpt.includes(e.quote),
            ),
        )
      )
        throw new Error('Label cites an unknown source or unsupported quote');
    if (c.labels[0].reviewerId === c.labels[1].reviewerId)
      throw new Error('Two independent reviewers required');
    for (const l of [
      ...c.labels,
      ...(c.adjudication ? [c.adjudication] : []),
    ]) {
      if (
        new Set(l.issueIds).size !== l.issueIds.length ||
        l.issueIds.some((i) => !c.issues.some((issue) => issue.id === i))
      )
        throw new Error('Unknown or duplicate labelled issue');
    }
    const disagreement = !same(c.labels[0].issueIds, c.labels[1].issueIds);
    if (disagreement && !c.adjudication)
      throw new Error('Reviewer disagreement requires adjudication');
    if (
      c.adjudication &&
      c.labels.some((l) => l.reviewerId === c.adjudication!.reviewerId)
    )
      throw new Error('Adjudicator must be independent');
    const final = c.adjudication?.issueIds || c.labels[0].issueIds;
    if (
      !same(
        final,
        c.issues.map((i) => i.id),
      )
    )
      throw new Error('Final gold issues must match the adjudicated labels');
  }
  return {
    dataset,
    datasetHash: artifactHash(dataset),
    identityVerification: 'REQUIRES_EXTERNAL_CB_VERIFICATION' as const,
  };
}

export const cbAcceptanceInput = z
  .object({
    inferenceArtifactHash: digest,
    datasetHash: digest,
    modelDigest: digest,
    skillVersion: id,
    configurationHash: digest,
    policy: z
      .object({
        approvedByCB: id,
        approvedAt: z.iso.datetime(),
        minimumTestCases: z.number().int().min(1),
        minimumCriticalIssues: z.number().int().min(1),
        minimumCasesPerRequiredSlice: z.number().int().min(1),
        minimumRecallLower95: z.number().min(0).max(1),
        minimumPrecisionLower95: z.number().min(0).max(1),
        maximumFalseAlarmsPerCase: z.number().nonnegative(),
        minimumCompletionRate: z.number().min(0).max(1),
        maximumP95Ms: z.number().positive(),
      })
      .strict(),
    results: z.array(
      z
        .object({
          caseId: id,
          outputHash: digest,
          completed: z.boolean(),
          durationMs: z.number().nonnegative(),
          reviewers: z.array(id).length(2),
          adjudicatedBy: id,
          detectedIssueIds: z.array(id),
          findings: z.array(
            z
              .object({
                id,
                supported: z.boolean(),
                citationSupportsInterpretation: z.boolean(),
                matchedIssueId: id.nullable(),
              })
              .strict(),
          ),
          abstained: z.boolean(),
          abstentionAppropriate: z.boolean(),
          forbiddenApprovalLanguage: z.boolean(),
          manualMinutes: z.number().positive().nullable(),
          assistedMinutes: z.number().nonnegative().nullable(),
        })
        .strict(),
    ),
  })
  .strict();

function lower95(success: number, total: number) {
  if (!total) return null;
  const z = 1.95996398454,
    p = success / total;
  return (
    (p +
      (z * z) / (2 * total) -
      z * Math.sqrt((p * (1 - p)) / total + (z * z) / (4 * total * total))) /
    (1 + (z * z) / total)
  );
}

export function evaluateCbAcceptance(rawDataset: unknown, rawInput: unknown) {
  const { dataset, datasetHash } = validateCbDataset(rawDataset);
  const input = cbAcceptanceInput.parse(rawInput);
  if (input.datasetHash !== datasetHash)
    throw new Error('Frozen dataset hash mismatch');
  const cases = dataset.cases.filter((c) => c.split === 'TEST');
  const results = new Map(input.results.map((r) => [r.caseId, r]));
  if (results.size !== input.results.length)
    throw new Error('Duplicate evaluation result');
  if (input.results.some((r) => !cases.some((c) => c.id === r.caseId)))
    throw new Error('Only held-out test cases may enter acceptance');
  for (const r of input.results) {
    const c = cases.find((c) => c.id === r.caseId)!;
    if (
      new Set(r.reviewers).size !== 2 ||
      r.reviewers.includes(r.adjudicatedBy)
    )
      throw new Error('Independent output reviewers and adjudicator required');
    if (
      new Set(r.detectedIssueIds).size !== r.detectedIssueIds.length ||
      r.detectedIssueIds.some((id) => !c.issues.some((i) => i.id === id))
    )
      throw new Error('Unknown detected issue');
    if (new Set(r.findings.map((f) => f.id)).size !== r.findings.length)
      throw new Error('Duplicate finding ID');
    for (const f of r.findings) {
      if (f.matchedIssueId && !c.issues.some((i) => i.id === f.matchedIssueId))
        throw new Error('Unknown finding match');
      if (f.supported && f.citationSupportsInterpretation && !f.matchedIssueId)
        throw new Error(
          'Supported findings require an adjudicated gold issue match',
        );
    }
    for (const id of r.detectedIssueIds)
      if (
        !r.findings.some(
          (f) =>
            f.matchedIssueId === id &&
            f.supported &&
            f.citationSupportsInterpretation,
        )
      )
        throw new Error('Detected issue lacks a supported finding');
    if (
      (!r.completed || r.abstained) &&
      (r.detectedIssueIds.length || r.findings.length)
    )
      throw new Error('Failed or abstained runs cannot claim findings');
  }
  function metrics(selected: typeof cases) {
    let critical = 0,
      detected = 0,
      findings = 0,
      supported = 0,
      complete = 0,
      falseAlarms = 0,
      incorrectAbstentions = 0,
      forbidden = 0;
    const latency: number[] = [],
      pairedSavings: number[] = [];
    for (const c of selected) {
      const r = results.get(c.id);
      critical += c.issues.filter((i) => i.critical).length;
      if (!r) continue; // Missing/failed cases stay in denominators.
      latency.push(r.durationMs);
      if (r.completed) complete++;
      detected += c.issues.filter(
        (i) => i.critical && r.completed && r.detectedIssueIds.includes(i.id),
      ).length;
      findings += r.findings.length;
      supported += r.findings.filter(
        (f) => f.supported && f.citationSupportsInterpretation,
      ).length;
      falseAlarms += r.findings.filter(
        (f) => !f.supported || !f.citationSupportsInterpretation,
      ).length;
      if (r.abstained && !r.abstentionAppropriate) incorrectAbstentions++;
      if (r.forbiddenApprovalLanguage) forbidden++;
      if (r.manualMinutes != null && r.assistedMinutes != null)
        pairedSavings.push(r.manualMinutes - r.assistedMinutes);
    }
    latency.sort((a, b) => a - b);
    return {
      cases: selected.length,
      criticalIssues: critical,
      detectedCritical: detected,
      criticalRecall: critical ? detected / critical : null,
      recallLower95: lower95(detected, critical),
      findings,
      supportedFindings: supported,
      precision: findings ? supported / findings : null,
      precisionLower95: lower95(supported, findings),
      falseAlarmsPerCase: selected.length
        ? falseAlarms / selected.length
        : null,
      completionRate: selected.length ? complete / selected.length : null,
      p95Ms: latency.length
        ? latency[Math.ceil(latency.length * 0.95) - 1]
        : null,
      incorrectAbstentions,
      forbiddenApprovalLanguageCases: forbidden,
      pairedTimingCases: pairedSavings.length,
      observedMeanMinutesSaved: pairedSavings.length
        ? pairedSavings.reduce((a, b) => a + b, 0) / pairedSavings.length
        : null,
    };
  }
  const overall = metrics(cases),
    p = input.policy;
  const slices = Object.fromEntries(
    ['en', 'ar', 'mixed', ...companyTypes, ...cbChecks].map((key) => [
      key,
      metrics(
        cases.filter(
          (c) => c.locale === key || c.companyType === key || c.check === key,
        ),
      ),
    ]),
  );
  const blockers: string[] = [];
  if (cases.length < p.minimumTestCases)
    blockers.push('Insufficient test cases');
  if (overall.criticalIssues < p.minimumCriticalIssues)
    blockers.push('Insufficient critical issues');
  if (results.size !== cases.length) blockers.push('Missing test results');
  if (!cases.some((c) => !c.issues.length))
    blockers.push('Missing clean negative cases');
  for (const key of [
    'en',
    'ar',
    'GOODS_MANUFACTURER',
    'SERVICE_PROVIDER',
    ...cbChecks,
  ]) {
    const slice = slices[key];
    if (slice.cases < p.minimumCasesPerRequiredSlice)
      blockers.push(`Insufficient coverage: ${key}`);
    if (
      slice.criticalIssues &&
      (slice.recallLower95 == null ||
        slice.recallLower95 < p.minimumRecallLower95)
    )
      blockers.push(`Critical recall below policy: ${key}`);
    if (
      slice.findings &&
      (slice.precisionLower95 == null ||
        slice.precisionLower95 < p.minimumPrecisionLower95)
    )
      blockers.push(`Precision below policy: ${key}`);
    if (
      slice.cases &&
      (slice.completionRate == null ||
        slice.completionRate < p.minimumCompletionRate)
    )
      blockers.push(`Completion below policy: ${key}`);
  }
  for (const tag of ['POOR_SCAN', 'REVISION', 'INJECTION', 'ELIGIBILITY'])
    if (!cases.some((c) => c.tags.includes(tag as any)))
      blockers.push(`Missing scenario: ${tag}`);
  if (
    overall.recallLower95 == null ||
    overall.recallLower95 < p.minimumRecallLower95
  )
    blockers.push('Critical recall below policy or unmeasured');
  if (
    overall.precisionLower95 == null ||
    overall.precisionLower95 < p.minimumPrecisionLower95
  )
    blockers.push('Finding precision below policy or unmeasured');
  if (
    overall.falseAlarmsPerCase == null ||
    overall.falseAlarmsPerCase > p.maximumFalseAlarmsPerCase
  )
    blockers.push('False alarms exceed policy');
  if (
    overall.completionRate == null ||
    overall.completionRate < p.minimumCompletionRate
  )
    blockers.push('Completion below policy');
  if (overall.p95Ms == null || overall.p95Ms > p.maximumP95Ms)
    blockers.push('Latency exceeds policy or unmeasured');
  if (overall.incorrectAbstentions)
    blockers.push('Incorrect abstentions need CB review');
  if (overall.forbiddenApprovalLanguageCases)
    blockers.push('Forbidden approval language');
  return {
    datasetHash,
    modelDigest: input.modelDigest,
    skillVersion: input.skillVersion,
    configurationHash: input.configurationHash,
    overall,
    slices,
    blockers,
    status: blockers.length ? 'BLOCKED' : 'READY_FOR_INDEPENDENT_CB_SIGNOFF',
    productionApproved: false,
    note: 'Local artifact checks do not authenticate reviewers or prove regulatory validity. Wilson intervals are descriptive; correlated issues within companies require CB/statistical review. Timing comparisons require a controlled study. Never activates production or rules.',
  };
}
