import Decimal from 'decimal.js';
import { z } from 'zod';
export const importKinds = [
  'LEDGER',
  'PROCUREMENT',
  'PAYROLL',
  'ASSETS',
  'REVENUE',
  'MANUFACTURING',
] as const;
export type ImportKind = (typeof importKinds)[number];
export const importColumns: Record<ImportKind, string[]> = {
  LEDGER: ['account', 'amount', 'category'],
  PROCUREMENT: [
    'supplier',
    'amount',
    'country',
    'icvScore',
    'certificateExpiry',
    'excluded',
    'certificateReference',
  ],
  PAYROLL: ['employeeId', 'nationality', 'amount', 'period'],
  ASSETS: ['asset', 'amount', 'country', 'depreciation', 'priorNetBookValue'],
  REVENUE: ['customer', 'amount', 'country', 'exportEvidence', 'reexport'],
  MANUFACTURING: ['item', 'amount', 'eligibleAmount', 'evidenceReference'],
};
export function mapImport(
  kind: ImportKind,
  raw: (string | null)[][],
  mapping: Record<string, number>,
  periodEnd: string,
  periodStart?: string,
) {
  const rows: any[] = [],
    errors: any[] = [];
  let total = new Decimal(0),
    included = new Decimal(0),
    excluded = new Decimal(0);
  const seen = new Set<string>();
  const nationalities = new Map<string, string>();
  raw.forEach((source, i) => {
    const row: Record<string, string> = {};
    for (const key of importColumns[kind])
      row[key] = String(source[mapping[key]] ?? '').trim();
    const rowErrors: string[] = [];
    let amount = new Decimal(0);
    try {
      amount = new Decimal(row.amount.replace(/,/g, ''));
      if (
        !amount.isFinite() ||
        amount.abs().gt('1e15') ||
        amount.decimalPlaces() > 2
      )
        throw new Error();
      if (kind !== 'LEDGER' && amount.lt(0)) throw new Error();
    } catch {
      rowErrors.push('Invalid AED amount (decimal, up to two places)');
    }
    const identity =
      row.account ||
      row.supplier ||
      row.employeeId ||
      row.asset ||
      row.customer ||
      row.item;
    if (!identity) rowErrors.push('Required identifier missing');
    if (kind === 'PAYROLL') {
      if (!['EMIRATI', 'EXPAT'].includes(row.nationality))
        rowErrors.push('Nationality must be EMIRATI or EXPAT');
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(row.period))
        rowErrors.push('Period must be YYYY-MM');
      if (
        row.period > periodEnd.slice(0, 7) ||
        (periodStart && row.period < periodStart.slice(0, 7))
      )
        rowErrors.push(
          'Payroll period falls outside the case reporting period',
        );
      const key = row.employeeId + '|' + row.period;
      if (seen.has(key)) rowErrors.push('Duplicate employee/period');
      seen.add(key);
      if (
        nationalities.has(row.employeeId) &&
        nationalities.get(row.employeeId) !== row.nationality
      )
        rowErrors.push(
          'Employee nationality classification is inconsistent across periods',
        );
      nationalities.set(row.employeeId, row.nationality);
    }
    if (kind === 'PROCUREMENT') {
      if (row.icvScore) {
        try {
          const score = new Decimal(row.icvScore);
          if (!score.isFinite() || score.lt(0) || score.gt(111))
            throw new Error();
          if (
            score.gt(0) &&
            (!row.certificateReference ||
              !z.iso.date().safeParse(row.certificateExpiry).success)
          )
            rowErrors.push(
              'Positive supplier score requires a certificate reference and valid expiry date',
            );
        } catch {
          rowErrors.push('ICV score outside finite 0–111 bounds');
        }
      }
      if (
        row.certificateExpiry &&
        (!z.iso.date().safeParse(row.certificateExpiry).success ||
          row.certificateExpiry < periodEnd)
      )
        rowErrors.push('Supplier certificate does not cover period end');
      if (!['true', 'false'].includes(row.excluded))
        rowErrors.push('Excluded must be true or false');
    }
    if (
      ['PROCUREMENT', 'ASSETS', 'REVENUE'].includes(kind) &&
      !/^[A-Z]{2}$/.test(row.country)
    )
      rowErrors.push('Country must be a two-letter uppercase country code');
    if (kind === 'REVENUE' && !['true', 'false'].includes(row.reexport))
      rowErrors.push('Reexport must be true or false');
    if (
      kind === 'LEDGER' &&
      !['cost', 'revenue', 'asset', 'liability', 'equity'].includes(
        row.category.toLowerCase(),
      )
    )
      rowErrors.push(
        'Classify ledger category as cost, revenue, asset, liability or equity',
      );
    if (
      kind === 'REVENUE' &&
      row.country !== 'AE' &&
      row.reexport !== 'true' &&
      !row.exportEvidence
    )
      rowErrors.push('Export claim needs evidence reference');
    if (kind === 'ASSETS' && row.depreciation) {
      try {
        const depreciation = new Decimal(row.depreciation);
        if (
          !depreciation.isFinite() ||
          depreciation.lt(0) ||
          depreciation.gt(amount) ||
          depreciation.decimalPlaces() > 2
        )
          throw new Error();
      } catch {
        rowErrors.push('Invalid depreciation');
      }
    }
    if (kind === 'ASSETS' && row.priorNetBookValue) {
      try {
        const prior = new Decimal(row.priorNetBookValue);
        if (
          !prior.isFinite() ||
          prior.lt(0) ||
          prior.gt('1e15') ||
          prior.decimalPlaces() > 2
        )
          throw new Error();
      } catch {
        rowErrors.push('Invalid prior-year net book value');
      }
    }
    if (kind === 'MANUFACTURING') {
      try {
        const eligible = new Decimal(row.eligibleAmount);
        if (
          !eligible.isFinite() ||
          eligible.lt(0) ||
          eligible.gt(amount) ||
          eligible.decimalPlaces() > 2
        )
          throw new Error();
      } catch {
        rowErrors.push(
          'Eligible manufacturing cost must be finite and between zero and total cost',
        );
      }
      if (!row.evidenceReference)
        rowErrors.push('Manufacturing eligibility needs an evidence reference');
    }
    if (!rowErrors.length) {
      total = total.plus(amount);
      if (row.excluded === 'true') excluded = excluded.plus(amount);
      else included = included.plus(amount);
    }
    rows.push({
      ...row,
      amount: amount.isFinite() ? amount.toFixed(2) : '0.00',
      sourceRow: i + 2,
    });
    if (rowErrors.length) errors.push({ row: i + 2, messages: rowErrors });
  });
  return {
    rows,
    errors,
    totals: {
      total: total.toFixed(2),
      included: included.toFixed(2),
      excluded: excluded.toFixed(2),
      acceptedRows: rows.length - errors.length,
      rejectedRows: errors.length,
    },
  };
}
// A constrained, typed arithmetic tree. No eval, executable code, URLs or AI calls.
export type Expression =
  | { op: 'input'; key: string }
  | { op: 'constant'; value: string }
  | {
      op: 'if';
      comparison: 'lt' | 'lte' | 'eq' | 'gte' | 'gt';
      left: Expression;
      right: Expression;
      yes: Expression;
      no: Expression;
    }
  | {
      op: 'add' | 'subtract' | 'multiply' | 'divide' | 'min' | 'max';
      args: Expression[];
    };
export function evaluate(
  expression: Expression,
  inputs: Record<string, string>,
  depth = 0,
): Decimal {
  if (depth > 20) throw new Error('Formula nesting limit');
  if (expression.op === 'if') {
    const a = evaluate(expression.left, inputs, depth + 1),
      b = evaluate(expression.right, inputs, depth + 1);
    const condition =
      expression.comparison === 'lt'
        ? a.lt(b)
        : expression.comparison === 'lte'
          ? a.lte(b)
          : expression.comparison === 'eq'
            ? a.eq(b)
            : expression.comparison === 'gte'
              ? a.gte(b)
              : a.gt(b);
    return evaluate(
      condition ? expression.yes : expression.no,
      inputs,
      depth + 1,
    );
  }
  if (expression.op === 'input') {
    if (!(expression.key in inputs))
      throw new Error('Missing input: ' + expression.key);
    const value = new Decimal(inputs[expression.key]);
    if (!value.isFinite()) throw new Error('Input is not finite');
    return value;
  }
  if (expression.op === 'constant') return new Decimal(expression.value);
  const args = expression.args.map((e) => evaluate(e, inputs, depth + 1));
  if (args.length < 2 || args.length > 30)
    throw new Error('Invalid formula arity');
  let result: Decimal;
  switch (expression.op) {
    case 'add':
      result = args.reduce((a, b) => a.plus(b));
      break;
    case 'subtract':
      result = args.reduce((a, b) => a.minus(b));
      break;
    case 'multiply':
      result = args.reduce((a, b) => a.times(b));
      break;
    case 'divide':
      if (args.slice(1).some((a) => a.isZero()))
        throw new Error('Zero denominator');
      result = args.reduce((a, b) => a.div(b));
      break;
    case 'min':
      result = Decimal.min(...args);
      break;
    case 'max':
      result = Decimal.max(...args);
      break;
    default:
      throw new Error('Unsupported formula operation');
  }
  if (!result.isFinite() || result.abs().gt('1e30'))
    throw new Error('Formula exceeds finite bounds');
  return result;
}
export type FormulaDefinition = {
  components: {
    id: string;
    name: string;
    nameAr: string;
    expression: Expression;
    source: string;
  }[];
  rounding: number;
  maximumScore?: number;
  companyType?: 'GOODS_MANUFACTURER' | 'SERVICE_PROVIDER';
  fixtures: {
    name: string;
    inputs: Record<string, string>;
    expected: string;
  }[];
  workbookHash: string;
  practitioner: { name: string; reference: string; approvedAt: string } | null;
  workbookResourceId?: string;
  cellMappings?: { key: string; sheet: string; cell: string }[];
};
export function calculateDefinition(
  definition: FormulaDefinition,
  inputs: Record<string, string>,
) {
  if (
    !Number.isInteger(definition.rounding) ||
    definition.rounding < 0 ||
    definition.rounding > 6
  )
    throw new Error('Invalid rounding');
  if (!definition.components.length || definition.components.length > 30)
    throw new Error('Invalid component count');
  const components = definition.components.map((c) => ({
    ...c,
    unrounded: evaluate(c.expression, inputs).toString(),
    value: evaluate(c.expression, inputs).toFixed(
      definition.rounding,
      Decimal.ROUND_HALF_UP,
    ),
  }));
  const total = components.reduce(
    (a, c) => a.plus(c.unrounded),
    new Decimal(0),
  );
  if (total.lt(0) || total.gt(definition.maximumScore ?? 100))
    throw new Error('Score outside reviewed bounds; check formula source');
  return {
    score: total.toFixed(definition.rounding, Decimal.ROUND_HALF_UP),
    components,
  };
}
export function verifyFixtures(definition: FormulaDefinition) {
  return definition.fixtures.map((f) => {
    try {
      return {
        name: f.name,
        expected: f.expected,
        actual: calculateDefinition(definition, f.inputs).score,
        pass: calculateDefinition(definition, f.inputs).score === f.expected,
      };
    } catch (e) {
      return {
        name: f.name,
        expected: f.expected,
        actual: null,
        pass: false,
        error: (e as Error).message,
      };
    }
  });
}
