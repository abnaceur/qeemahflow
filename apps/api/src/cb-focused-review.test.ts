import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  focusedInput,
  expandFocusedAnswer,
  focusedSchema,
  type FocusedContext,
} from './cb-focused-review';
import { runCbModel } from './cb-model';
import { reviewContext } from './cb-review-skill';

const context: FocusedContext = {
  check: 'IDENTITY',
  sources: [
    {
      id: 'case-manifest',
      label: 'Manifest',
      text: 'Company: Example LLC.',
      historical: false,
      truncated: false,
    },
    {
      id: 'doc:1',
      label: 'Page 1',
      text: 'Company: Different LLC.',
      historical: false,
      truncated: false,
    },
  ],
  references: [],
  limitations: [],
};
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
describe('Focused extractive CB review', () => {
  it('keeps CSV identifiers intact and excludes manifest filenames from identity comparisons', () => {
    const csv = '{ "field": "afs.entity_name", "value": "Different LLC" }';
    const input = focusedInput({
      ...context,
      sources: [
        {
          ...context.sources[0],
          text: 'Company: Example LLC\nCompany type: SERVICE_PROVIDER\nReporting period: 2025-12-31\nafs: company-evidence.csv',
        },
        { ...context.sources[1], text: csv },
      ],
    });
    expect(input.passages.map((p) => p.quote)).toEqual([
      'Company: Example LLC',
      csv,
    ]);
    expect(input.leftIds).toHaveLength(1);
    expect(input.rightIds).toHaveLength(1);
  });
  it('renders only exact server-owned passages and requires both comparison sides', () => {
    const input = focusedInput(context);
    const result = expandFocusedAnswer(
      {
        outcome: 'DIFFERENCE',
        leftId: input.leftIds[0],
        rightId: input.rightIds[0],
        ruleIds: [],
      },
      context,
      'en',
    );
    expect(result.assessment).toBe('REVIEW_REQUIRED');
    expect(result.findings[0].citations).toEqual(
      context.sources.map((s) => ({ sourceId: s.id, quote: s.text })),
    );
    expect(result.findings[0].severity).toBe('REVIEW');
    for (const [leftId, rightId] of [
      ['E1', 'NONE'],
      ['invented', 'E2'],
      ['E1', 'E1'],
    ])
      expect(() =>
        expandFocusedAnswer(
          { outcome: 'DIFFERENCE', leftId, rightId, ruleIds: [] },
          context,
          'en',
        ),
      ).toThrow();
  });
  it('does not permit prose, fabricated quotes or actions in the model wire output', () => {
    const base = {
      outcome: 'DIFFERENCE',
      leftId: 'E1',
      rightId: 'E2',
      ruleIds: [],
    };
    for (const extra of [
      { quote: 'invented' },
      { approve: true },
      { score: 90 },
      { explanation: 'unsupported assertion' },
    ])
      expect(() =>
        expandFocusedAnswer({ ...base, ...extra }, context, 'en'),
      ).toThrow();
    expect(
      focusedSchema(focusedInput(context)).properties.ruleIds.maxItems,
    ).toBe(0);
    expect(focusedSchema(focusedInput(context)).properties.leftId.enum).toEqual(
      ['NONE', 'E1'],
    );
    expect(
      focusedSchema(focusedInput(context)).properties.rightId.enum,
    ).toEqual(['NONE', 'E2']);
  });
  it('abstains without inference when evidence is absent, unreadable or rules unavailable', async () => {
    vi.stubEnv('CB_AI_URL', 'http://localhost:11439');
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    for (const c of [
      { ...context, sources: context.sources.slice(0, 1) },
      {
        ...context,
        sources: context.sources.map((s) => ({
          ...s,
          extractionWarning: 'OCR needs review',
        })),
      },
      { ...context, check: 'ELIGIBILITY' as const },
    ]) {
      const result = await runCbModel('qwen3.5:4b', 'en', c);
      expect(result.result.assessment).toBe('INSUFFICIENT_EVIDENCE');
      expect(result.result.execution).toBe('PREFLIGHT_ABSTENTION');
      expect(result.modelDigest).toBeNull();
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });
  it('never uses historical evidence as current identity evidence and requires same-requirement revisions', () => {
    const history = {
      ...context.sources[1],
      id: 'old',
      historical: true,
      requirementKey: 'payroll',
    };
    expect(
      focusedInput({ ...context, sources: [context.sources[0], history] })
        .insufficient,
    ).toBe(true);
    expect(
      focusedInput({
        ...context,
        check: 'REVISION',
        sources: [{ ...context.sources[1], requirementKey: 'afs' }, history],
      }).insufficient,
    ).toBe(true);
    const revision = {
      ...context,
      check: 'REVISION' as const,
      sources: [
        { ...context.sources[1], requirementKey: 'afs' },
        { ...history, requirementKey: 'afs' },
      ],
    };
    expect(
      expandFocusedAnswer(
        { outcome: 'DIFFERENCE', leftId: 'E2', rightId: 'E1', ruleIds: [] },
        revision,
        'ar',
      ).findings[0].category,
    ).toBe('CORRECTION_REVIEW');
  });
  it('keeps no-difference and insufficient-evidence distinct and never calls either approval', () => {
    expect(
      expandFocusedAnswer(
        { outcome: 'NO_DIFFERENCE', leftId: 'E1', rightId: 'E2', ruleIds: [] },
        context,
        'en',
      ).assessment,
    ).toBe('NO_ISSUE_FOUND_IN_EXCERPTS');
    expect(
      expandFocusedAnswer(
        {
          outcome: 'INSUFFICIENT_EVIDENCE',
          leftId: 'NONE',
          rightId: 'NONE',
          ruleIds: [],
        },
        context,
        'en',
      ).findings,
    ).toEqual([]);
  });
  it('retrieves relevant later pages and preserves task-independent staleness hashes', () => {
    const c: any = {
      version: 1,
      profile: {},
      entity: { name: 'Example LLC', companyType: 'SERVICE_PROVIDER' },
      periodStart: '2025-01-01',
      periodEnd: '2025-12-31',
      fields: [],
      documents: [
        {
          id: 'doc',
          name: 'afs.pdf',
          requirementKey: 'afs',
          version: 1,
          status: 'VALID',
          sha256: 'a',
          extraction: {
            pages: [
              { page: 1, text: 'Unrelated cover material '.repeat(200) },
              {
                page: 9,
                text: 'Reporting period ended 2023-12-31. Company Example LLC.',
              },
            ],
          },
        },
      ],
    };
    const result = reviewContext(c, [], 'PERIOD');
    expect(result.sources[1].label).toContain('page 9');
    expect(result.sources[1].text).toContain('2023-12-31');
    expect(result.inputHash).toBe(reviewContext(c, [], 'IDENTITY').inputHash);
  });
});
