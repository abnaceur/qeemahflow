import { describe, it, expect } from 'vitest';
import {
  mapImport,
  calculateDefinition,
  evaluate,
  verifyFixtures,
  type FormulaDefinition,
} from './index';
const arithmetic: FormulaDefinition = {
  components: [
    {
      id: 'arithmetic-only',
      name: 'Arithmetic test — not ICV',
      nameAr: 'اختبار حسابي',
      source: 'https://example.invalid/test',
      expression: {
        op: 'multiply',
        args: [
          { op: 'input', key: 'test.ratio' },
          { op: 'constant', value: '100' },
        ],
      },
    },
  ],
  rounding: 4,
  fixtures: [
    { name: 'quarter', inputs: { 'test.ratio': '0.25' }, expected: '25.0000' },
    { name: 'zero', inputs: { 'test.ratio': '0' }, expected: '0.0000' },
  ],
  workbookHash: '0'.repeat(64),
  practitioner: null,
};
describe('Controlled arithmetic framework (no official formula fixtures)', () => {
  it('is reproducible, decimal exact and fixture gated', () => {
    expect(verifyFixtures(arithmetic).every((f) => f.pass)).toBe(true);
    expect(
      calculateDefinition(arithmetic, { 'test.ratio': '0.333333' }).score,
    ).toBe('33.3333');
    expect(calculateDefinition(arithmetic, { 'test.ratio': '0.25' })).toEqual(
      calculateDefinition(arithmetic, { 'test.ratio': '0.25' }),
    );
  });
  it('rejects missing inputs, zero division, nonfinite and out-of-range scores', () => {
    expect(() => calculateDefinition(arithmetic, {})).toThrow('Missing input');
    expect(() =>
      calculateDefinition(arithmetic, { 'test.ratio': 'NaN' }),
    ).toThrow();
    expect(() =>
      calculateDefinition(arithmetic, { 'test.ratio': '1.01' }),
    ).toThrow('outside');
    expect(() =>
      evaluate(
        {
          op: 'divide',
          args: [
            { op: 'constant', value: '1' },
            { op: 'constant', value: '0' },
          ],
        },
        {},
      ),
    ).toThrow('Zero denominator');
  });
  it('checks caps and rounding across 101 boundary fixtures', () => {
    for (let i = 0; i <= 100; i++) {
      const result = calculateDefinition(arithmetic, {
        'test.ratio': String(i / 100),
      });
      expect(result.score).toBe(i.toFixed(4));
    }
  });
  it('does not accept a fixture with a different expected output', () => {
    expect(
      verifyFixtures({
        ...arithmetic,
        fixtures: [
          {
            name: 'wrong',
            inputs: { 'test.ratio': '0.25' },
            expected: '26.0000',
          },
        ],
      })[0].pass,
    ).toBe(false);
  });
});
describe('Financial imports', () => {
  it('reconciles 1,000 rows without floating point drift', () => {
    const result = mapImport(
      'LEDGER',
      Array.from({ length: 1000 }, (_, i) => ['A' + i, '0.10', 'cost']),
      { account: 0, amount: 1, category: 2 },
      '2025-12-31',
    );
    expect(result.errors).toHaveLength(0);
    expect(result.totals.total).toBe('100.00');
    expect(result.rows[999].sourceRow).toBe(1001);
  });
  it('excludes invalid rows from totals and retains rejection locations', () => {
    const r = mapImport(
      'PAYROLL',
      [
        ['emp1', 'EMIRATI', '1000.00', '2025-12'],
        ['emp1', 'EMIRATI', '1000.00', '2025-12'],
        ['emp2', 'EXPAT', 'oops', '2025-12'],
      ],
      { employeeId: 0, nationality: 1, amount: 2, period: 3 },
      '2025-12-31',
    );
    expect(r.totals.total).toBe('1000.00');
    expect(r.errors.map((e) => e.row)).toEqual([3, 4]);
  });
  it('rejects expired supplier certificates and unsupported export claims', () => {
    expect(
      mapImport(
        'PROCUREMENT',
        [['vendor', '250.00', 'AE', '40', '2024-12-31', 'false']],
        {
          supplier: 0,
          amount: 1,
          country: 2,
          icvScore: 3,
          certificateExpiry: 4,
          excluded: 5,
        },
        '2025-12-31',
      ).errors,
    ).toHaveLength(1);
    expect(
      mapImport(
        'REVENUE',
        [['client', '100.00', 'US', '', 'false']],
        { customer: 0, amount: 1, country: 2, exportEvidence: 3, reexport: 4 },
        '2025-12-31',
      ).errors,
    ).toHaveLength(1);
  });
  it('keeps excluded procurement distinct', () => {
    const r = mapImport(
      'PROCUREMENT',
      [
        ['vendor', '12.50', 'AE', '', '', 'true'],
        ['vendor2', '7.50', 'AE', '', '', 'false'],
      ],
      {
        supplier: 0,
        amount: 1,
        country: 2,
        icvScore: 3,
        certificateExpiry: 4,
        excluded: 5,
      },
      '2025-12-31',
    );
    expect(r.totals).toMatchObject({
      total: '20.00',
      included: '7.50',
      excluded: '12.50',
    });
  });
});
