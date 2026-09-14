import Decimal from 'decimal.js';
import type { ImportKind } from './finance';

/** Inputs derived only from accepted, subsequently human-approved schedule rows.
 * Classification and supporting documents remain subject to eligibility review.
 * Payroll amount includes the claimed eligible salary/benefits/training total;
 * assets amount is gross cost, depreciation accumulated, priorNetBookValue net.
 */
export function aggregateImport(
  kind: ImportKind,
  rows: Record<string, any>[],
  companyType = 'SERVICE_PROVIDER',
) {
  const inputs: Record<string, string> = {};
  const sourceRows: Record<string, number[]> = {};
  const total = (
    rs: typeof rows,
    value = (r: (typeof rows)[number]) => new Decimal(r.amount),
  ) => rs.reduce<Decimal>((sum, row) => sum.plus(value(row)), new Decimal(0));
  const put = (
    key: string,
    value: Decimal | number,
    rs = rows,
    precision = 2,
  ) => {
    inputs[key] = new Decimal(value).toFixed(precision);
    sourceRows[key] = rs.map((r) => r.sourceRow);
  };
  if (kind === 'LEDGER') {
    const costs = rows.filter((r) => r.category.toLowerCase() === 'cost');
    put('ledger.total_cost', total(costs), costs);
  }
  if (kind === 'PROCUREMENT') {
    put('procurement.total', total(rows));
    const included = rows.filter((r) => r.excluded === 'false');
    put(
      'procurement.excluded',
      total(rows.filter((r) => r.excluded === 'true')),
    );
    if (companyType === 'SERVICE_PROVIDER') {
      put('cost.base', total(included), included);
      put(
        'cost.weighted',
        total(included, (r) =>
          new Decimal(r.amount)
            .mul(r.country === 'AE' ? r.icvScore || '0' : '0')
            .div(100),
        ),
        included,
        6,
      );
    }
  }
  if (kind === 'MANUFACTURING') {
    if (companyType !== 'GOODS_MANUFACTURER')
      throw new Error(
        'Manufacturing schedule requires a goods-manufacturer profile',
      );
    put('cost.base', total(rows));
    put(
      'cost.weighted',
      total(rows, (r) => new Decimal(r.eligibleAmount)),
      rows,
      6,
    );
  }
  if (kind === 'PAYROLL') {
    put('payroll.total', total(rows));
    for (const [nationality, prefix] of [
      ['EMIRATI', 'emirati'],
      ['EXPAT', 'expat'],
    ]) {
      const employees = rows.filter((r) => r.nationality === nationality);
      put(`${prefix}.cost`, total(employees), employees);
      put(
        `${prefix}.count`,
        new Set(employees.map((r) => r.employeeId)).size,
        employees,
        0,
      );
    }
  }
  if (kind === 'ASSETS') {
    const net = (r: (typeof rows)[number]) =>
      new Decimal(r.amount).minus(r.depreciation || 0);
    const local = rows.filter((r) => r.country === 'AE');
    put('assets.total', total(rows, net));
    put('assets.uae', total(local, net), local);
    // Never assume missing prior-year assets are zero.
    if (
      rows.length &&
      rows.every(
        (r) =>
          typeof r.priorNetBookValue === 'string' && r.priorNetBookValue !== '',
      )
    )
      put(
        'assets.previous_uae',
        total(local, (r) => new Decimal(r.priorNetBookValue)),
        local,
      );
  }
  if (kind === 'REVENUE') {
    put('revenue.total', total(rows));
    const exports = rows.filter(
      (r) => r.country !== 'AE' && r.reexport === 'false' && r.exportEvidence,
    );
    put('revenue.export', total(exports), exports);
  }
  return { inputs, sourceRows };
}
