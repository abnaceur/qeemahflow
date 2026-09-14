import { describe, expect, it } from 'vitest';
import {
  aggregateImport,
  mapImport,
  importColumns,
  validateIcvInputs,
  icvInputKeys,
  type ImportKind,
} from './index';
const mapped = (kind: ImportKind, rows: Record<string, string>[]) =>
  mapImport(
    kind,
    rows.map((row) => importColumns[kind].map((key) => row[key] || '')),
    Object.fromEntries(importColumns[kind].map((key, index) => [key, index])),
    '2025-12-31',
    '2025-01-01',
  );
describe('ICV business integrity', () => {
  it('rejects nonfinite, fractional and inconsistent national inputs', () => {
    const base = Object.fromEntries(icvInputKeys.map((key) => [key, '0']));
    expect(validateIcvInputs(base)).toEqual(base);
    for (const [key, value] of [
      ['assets.uae', '1'],
      ['revenue.export', '1'],
      ['expat.count', '1.5'],
      ['technology.itti', '1.1'],
      ['sustainability.policies', '5'],
      ['sustainability.certification', '0.5'],
      ['cost.base', 'NaN'],
      ['emirati.cost', '1'],
    ])
      expect(() => validateIcvInputs({ ...base, [key]: value })).toThrow();
  });
  it('rejects invalid payroll months, periods and inconsistent nationality', () => {
    for (const period of ['2025-99', '2025-00', '2024-12', '2026-01'])
      expect(
        mapped('PAYROLL', [
          { employeeId: 'A', nationality: 'EMIRATI', amount: '10', period },
        ]).errors,
      ).toHaveLength(1);
    expect(
      mapped('PAYROLL', [
        {
          employeeId: 'A',
          nationality: 'EMIRATI',
          amount: '10',
          period: '2025-01',
        },
        {
          employeeId: 'A',
          nationality: 'EXPAT',
          amount: '10',
          period: '2025-02',
        },
      ]).errors,
    ).toHaveLength(1);
  });
  it('rejects nonfinite supplier scores and unsupported positive claims', () => {
    for (const icvScore of ['NaN', 'Infinity', '112', '40'])
      expect(
        mapped('PROCUREMENT', [
          {
            supplier: 'A',
            amount: '100',
            country: 'AE',
            excluded: 'false',
            icvScore,
          },
        ]).errors,
      ).toHaveLength(1);
  });
  it('derives weighted procurement excluding nonlocal and excluded claims', () => {
    const checked = mapped('PROCUREMENT', [
      {
        supplier: 'A',
        amount: '100',
        country: 'AE',
        excluded: 'false',
        icvScore: '40',
        certificateExpiry: '2026-01-01',
        certificateReference: 'cert-A',
      },
      { supplier: 'B', amount: '100', country: 'US', excluded: 'false' },
      { supplier: 'C', amount: '50', country: 'AE', excluded: 'true' },
    ]);
    expect(checked.errors).toEqual([]);
    const derived = aggregateImport('PROCUREMENT', checked.rows);
    expect(derived.inputs).toMatchObject({
      'procurement.total': '250.00',
      'procurement.excluded': '50.00',
      'cost.base': '200.00',
      'cost.weighted': '40.000000',
    });
    expect(derived.sourceRows['cost.base']).toEqual([2, 3]);
    expect(
      aggregateImport('PROCUREMENT', checked.rows, 'GOODS_MANUFACTURER').inputs[
        'cost.base'
      ],
    ).toBeUndefined();
  });
  it('derives payroll costs and unique employee counts, not monthly row counts', () => {
    const rows = mapped('PAYROLL', [
      {
        employeeId: 'A',
        nationality: 'EMIRATI',
        period: '2025-01',
        amount: '100',
      },
      {
        employeeId: 'A',
        nationality: 'EMIRATI',
        period: '2025-02',
        amount: '100',
      },
      {
        employeeId: 'B',
        nationality: 'EXPAT',
        period: '2025-01',
        amount: '50',
      },
    ]).rows;
    expect(aggregateImport('PAYROLL', rows).inputs).toEqual({
      'payroll.total': '250.00',
      'emirati.cost': '200.00',
      'emirati.count': '1',
      'expat.cost': '50.00',
      'expat.count': '1',
    });
  });
  it('uses net assets and does not fabricate missing prior-year values', () => {
    const rows = mapped('ASSETS', [
      { asset: 'A', amount: '100', depreciation: '30', country: 'AE' },
      { asset: 'B', amount: '50', depreciation: '10', country: 'US' },
    ]).rows;
    expect(aggregateImport('ASSETS', rows).inputs).toEqual({
      'assets.total': '110.00',
      'assets.uae': '70.00',
    });
    expect(
      aggregateImport('ASSETS', [{ amount: '10', country: 'AE' }]).inputs[
        'assets.previous_uae'
      ],
    ).toBeUndefined();
    expect(
      mapped('ASSETS', [
        { asset: 'A', amount: '100', depreciation: '101', country: 'AE' },
      ]).errors,
    ).toHaveLength(1);
  });
  it('separates cost ledger entries and manufacturing eligibility', () => {
    const ledger = mapped('LEDGER', [
      { account: 'A', category: 'cost', amount: '100' },
      { account: 'B', category: 'revenue', amount: '200' },
    ]);
    expect(aggregateImport('LEDGER', ledger.rows)).toEqual({
      inputs: { 'ledger.total_cost': '100.00' },
      sourceRows: { 'ledger.total_cost': [2] },
    });
    const goods = mapped('MANUFACTURING', [
      {
        item: 'A',
        amount: '100',
        eligibleAmount: '70',
        evidenceReference: 'origin-A',
      },
    ]);
    expect(
      aggregateImport('MANUFACTURING', goods.rows, 'GOODS_MANUFACTURER').inputs,
    ).toEqual({ 'cost.base': '100.00', 'cost.weighted': '70.000000' });
    expect(() => aggregateImport('MANUFACTURING', goods.rows)).toThrow();
  });
});
