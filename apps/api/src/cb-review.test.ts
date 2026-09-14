import { describe, expect, it } from 'vitest';
import { aiReviewDecision } from '@qeemah/contracts';
import { reviewContext, validateReviewOutput } from './cb-review-skill';
import { localModelUrl, groundedOutputSchema } from './cb-model';

const source = {
  id: 'doc:1',
  label: 'Page 1',
  text: 'Company is Example LLC. Period end is 2023-12-31.',
  historical: false,
  truncated: false,
};
const finding = {
  category: 'DOCUMENT_MISMATCH',
  severity: 'HIGH',
  title: 'Period mismatch',
  detail: 'The supplied period differs from the case period.',
  suggestedQuestion:
    'Please confirm which reporting period this document supports.',
  citations: [{ sourceId: 'doc:1', quote: 'Period end is 2023-12-31.' }],
  ruleIds: [],
  requiresHuman: true,
};
const output = {
  findings: [finding],
  limitations: ['Only the supplied excerpt was checked.'],
};
describe('CB AI review boundaries', () => {
  it('constrains generation to supplied source IDs and disables invented rule references', () => {
    const schema = groundedOutputSchema({ sources: [source], references: [] });
    expect(schema.properties.findings.items.properties.ruleIds.maxItems).toBe(
      0,
    );
    expect(
      schema.properties.findings.items.properties.citations.items.properties
        .sourceId.enum,
    ).toEqual(['doc:1']);
  });
  it('accepts only supported citations and keeps decisions advisory', () => {
    expect(
      validateReviewOutput(output, { sources: [source], references: [] })
        .findings[0].requiresHuman,
    ).toBe(true);
    for (const decision of ['APPROVE_EVIDENCE', 'CERTIFY', 'RESOLVE_QUERY'])
      expect(
        aiReviewDecision.safeParse({
          index: 0,
          decision,
          note: 'Attempted automatic approval',
        }).success,
      ).toBe(false);
  });
  it('rejects invented quotes, references, fields and tool/action output', () => {
    for (const change of [
      {
        citations: [{ sourceId: 'other', quote: 'Period end is 2023-12-31.' }],
      },
      {
        citations: [{ sourceId: 'doc:1', quote: 'The document is authentic' }],
      },
      { ruleIds: ['invented-law'] },
      { requiresHuman: false },
      { approve: true },
    ])
      expect(() =>
        validateReviewOutput(
          { ...output, findings: [{ ...finding, ...change }] },
          { sources: [source], references: [] },
        ),
      ).toThrow();
    expect(() =>
      validateReviewOutput(
        { ...output, tool_calls: [{}] },
        { sources: [source], references: [] },
      ),
    ).toThrow();
  });
  it('blocks cloud endpoints, credentials, paths and redirect-like URLs', () => {
    expect(localModelUrl('http://model-server:11434')).toBe(
      'http://model-server:11434',
    );
    for (const endpoint of [
      'https://hosted.example',
      'http://model-server.evil:11434',
      'http://user:pass@localhost',
      'http://localhost/proxy',
      'http://localhost?url=https://evil',
    ])
      expect(() => localModelUrl(endpoint)).toThrow();
  });
  it('bounds context, reports partial coverage, excludes quarantined data and retains previous versions', () => {
    const c: any = {
      version: 1,
      profile: {},
      entity: { name: 'Example LLC', companyType: 'SERVICE_PROVIDER' },
      periodStart: '2025-01-01',
      periodEnd: '2025-12-31',
      fields: [],
      documents: [
        {
          id: 'new',
          requirementKey: 'afs',
          name: 'new.pdf',
          version: 2,
          status: 'VALID',
          sha256: 'new',
          extraction: {
            pages: [
              { page: 1, text: 'A'.repeat(3000) },
              { page: 2, text: 'B'.repeat(3000) },
            ],
          },
        },
        {
          id: 'old',
          requirementKey: 'afs',
          name: 'old.pdf',
          version: 1,
          status: 'VALID',
          sha256: 'old',
          extraction: { pages: [{ page: 1, text: 'Previous company name' }] },
        },
        {
          id: 'bad',
          requirementKey: 'payroll',
          name: 'bad.pdf',
          version: 1,
          status: 'QUARANTINED',
          sha256: 'bad',
          extraction: { pages: [{ page: 1, text: 'SECRET MALWARE' }] },
        },
      ],
    };
    const context = reviewContext(c, []);
    expect(context.sources.some((s) => s.text.includes('SECRET MALWARE'))).toBe(
      false,
    );
    expect(
      context.coverage.find((d) => d.documentId === 'new')?.includedCharacters,
    ).toBe(1200);
    expect(
      context.sources.find((s) => s.documentId === 'old')?.historical,
    ).toBe(true);
    expect(context.sources.some((s) => s.truncated)).toBe(true);
    expect(reviewContext({ ...c, version: 2 }, []).inputHash).not.toBe(
      context.inputHash,
    );
    expect(
      reviewContext(
        {
          ...c,
          documents: c.documents.map((d: any) => ({
            ...d,
            status: 'PROCESSING',
          })),
        },
        [],
      ).inputHash,
    ).not.toBe(context.inputHash);
  });
});
