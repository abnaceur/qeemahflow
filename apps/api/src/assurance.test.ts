import { describe, expect, it, vi } from 'vitest';
import {
  approvedInputs,
  activeFormula,
  formulaActivationErrors,
} from './assurance';
import { nationalDraft } from '@qeemah/rules';
describe('Assurance provenance', () => {
  const id = '10000000-0000-4000-8000-000000000001';
  const source = {
    documents: [{ id: 'doc', requirementKey: 'ledger', status: 'VALID' }],
    fields: [
      {
        documentId: 'doc',
        key: 'cost.base',
        value: '100',
        status: 'APPROVED',
        method: 'approved-import/v2',
        source: `Import ${id}, Sheet1, rows 2`,
      },
    ],
    imports: [{ id, documentId: 'doc', status: 'APPROVED' }],
  };
  it('excludes rejected, superseded and missing import sources', () => {
    expect(approvedInputs(source as any)).toEqual({ 'cost.base': '100' });
    for (const status of ['REJECTED', 'SUPERSEDED', 'MAPPED'])
      expect(
        approvedInputs({
          ...source,
          imports: [{ ...source.imports[0], status }],
        } as any),
      ).toEqual({});
    expect(approvedInputs({ ...source, imports: [] } as any)).toEqual({});
  });
  it('excludes earlier document versions even if their import was approved', () => {
    expect(
      approvedInputs({
        ...source,
        documents: [
          { id: 'new', requirementKey: 'ledger', status: 'PROCESSING' },
          ...source.documents,
        ],
      } as any),
    ).toEqual({});
  });
  it('selects historical approved formula versions but never revoked ones', async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    await activeFormula(
      { regulatoryResource: { findFirst } } as any,
      'SERVICE_PROVIDER',
      '2025-12-31',
    );
    expect(findFirst.mock.calls[0][0].where).toMatchObject({
      status: { in: ['ACTIVE', 'SUPERSEDED', 'REVOKED'] },
      effectiveFrom: { lte: '2025-12-31' },
    });
    expect(findFirst.mock.calls[0][0].orderBy[0]).toEqual({
      effectiveFrom: 'desc',
    });
  });
  it('keeps unreviewed national rules fail-closed without workbook mappings', () => {
    const errors = formulaActivationErrors(
      nationalDraft('SERVICE_PROVIDER'),
      null,
    );
    expect(errors).toContain(
      'Named practitioner attestation and date required',
    );
    expect(errors).toContain(
      'Practitioner-reviewed workbook mappings required for every national ICV input',
    );
  });
});
