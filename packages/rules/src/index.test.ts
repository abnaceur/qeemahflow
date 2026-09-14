import { describe, it, expect } from 'vitest';
import {
  checklist,
  reconcile,
  hash,
  validate,
  calculate,
  assertTransition,
} from './index';
import { entitySchema, caseSchema, scenarioSchema } from '@qeemah/contracts';
describe('deterministic preparation controls', () => {
  it('requires manufacturer and export evidence only for applicable profiles', () => {
    const service = checklist('SERVICE_PROVIDER', {
      hasEmployees: false,
      hasSuppliers: false,
      hasExports: false,
    });
    expect(service.find((r) => r.key === 'industrial_licence')?.required).toBe(
      false,
    );
    const manufacturer = checklist('GOODS_MANUFACTURER', {
      hasEmployees: true,
      hasSuppliers: true,
      hasExports: true,
    });
    for (const key of [
      'industrial_licence',
      'exports',
      'wps',
      'payroll',
      'procurement',
    ])
      expect(manufacturer.find((r) => r.key === key)?.required).toBe(true);
  });
  it('reconciles exact decimals and rejects material differences', () => {
    expect(reconcile('0.30', '0.3')).toEqual({ delta: '0.00', matches: true });
    expect(reconcile('123456789012.12', '123456789012.11').matches).toBe(true);
    expect(reconcile('1000', '1000.02').matches).toBe(false);
    expect(() => reconcile('garbage', '1')).toThrow();
  });
  it('hashes snapshots regardless of object key order but preserves array order', () => {
    expect(hash({ a: 1, b: 2 })).toBe(hash({ b: 2, a: 1 }));
    expect(hash([1, 2])).not.toBe(hash([2, 1]));
  });
  it('does not permit calculation even when callers provide no blockers', () => {
    expect(() => calculate()).toThrow('RULESET_DISABLED');
  });
  it('does not permit certification by arbitrary state transition', () => {
    expect(() => assertTransition('COLLECTING', 'CERTIFIED')).toThrow();
    expect(() => assertTransition('DRAFT', 'COLLECTING')).not.toThrow();
    expect(() => assertTransition('CERTIFIED', 'COLLECTING')).toThrow();
  });
  it('rejects entity/profile input and reversed periods', () => {
    expect(
      entitySchema.safeParse({ name: 'X', companyType: 'GOODS_MANUFACTURER' })
        .success,
    ).toBe(false);
    expect(
      caseSchema.safeParse({
        entityId: '20000000-0000-4000-8000-000000000001',
        periodStart: '2025-12-31',
        periodEnd: '2025-01-01',
      }).success,
    ).toBe(false);
    expect(
      scenarioSchema.safeParse({
        name: 'Scenario',
        targetYear: 2026,
        assumptions: {
          uaeProcurement: '-100',
          budget: '1',
          months: 12,
          emiratiHires: 0,
        },
      }).success,
    ).toBe(false);
  });
  it('does not accept superseded approved values or scanned evidence as verified numbers', () => {
    const findings = validate({
      requirements: checklist('SERVICE_PROVIDER', {}),
      documents: [
        {
          id: 'old',
          requirementKey: 'afs',
          status: 'NEEDS_HUMAN_REVIEW',
          version: 1,
        },
        { id: 'new', requirementKey: 'afs', status: 'PROCESSING', version: 2 },
      ],
      fields: [
        {
          key: 'afs.entity_name',
          value: 'Example',
          status: 'APPROVED',
          documentId: 'old',
          source: 'page 1',
        },
      ],
      entityName: 'Example',
      periodEnd: '2025-12-31',
    });
    expect(findings.find((f) => f.id === 'identity.entity')?.outcome).toBe(
      'FAIL',
    );
    expect(findings.find((f) => f.id === 'required.afs')?.outcome).toBe('FAIL');
    expect(findings.find((f) => f.id === 'rules.practitioner')?.outcome).toBe(
      'FAIL',
    );
  });
  it('excludes rejected and proposed values from reconciliation', () => {
    const findings = validate({
      requirements: [],
      documents: [
        {
          id: 'd',
          requirementKey: 'afs',
          status: 'NEEDS_HUMAN_REVIEW',
          version: 1,
        },
      ],
      fields: [
        {
          key: 'afs.total_cost',
          value: '1000',
          status: 'PROPOSED',
          documentId: 'd',
          source: 'B2',
        },
        {
          key: 'ledger.total_cost',
          value: '1000',
          status: 'APPROVED',
          documentId: 'd',
          source: 'B3',
        },
      ],
      entityName: 'Demo',
      periodEnd: '2025-12-31',
    });
    expect(
      findings.find((f) => f.id === 'reconcile.afs.total_cost')?.outcome,
    ).toBe('FAIL');
  });
});
