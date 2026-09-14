import Decimal from 'decimal.js';

export const icvInputKeys = [
  'cost.weighted',
  'cost.base',
  'emirati.cost',
  'emirati.count',
  'expat.cost',
  'expat.count',
  'assets.uae',
  'assets.total',
  'assets.previous_uae',
  'revenue.export',
  'revenue.total',
  'company.within_uae',
  'technology.itti',
  'sustainability.certification',
  'sustainability.policies',
] as const;

/** Common domain boundary for national scoring, not a practitioner attestation. */
export function validateIcvInputs(values: Record<string, string>) {
  const inputs: Record<string, string> = {};
  for (const key of icvInputKeys) {
    const value = values[key];
    if (
      typeof value !== 'string' ||
      !/^\d+(\.\d{1,6})?$/.test(value) ||
      !new Decimal(value).isFinite() ||
      new Decimal(value).gt('1e15')
    )
      throw new Error(`Approve a non-negative numeric source value for ${key}`);
    inputs[key] = value;
  }
  for (const key of [
    'emirati.count',
    'expat.count',
    'sustainability.policies',
  ]) {
    if (!new Decimal(inputs[key]).isInteger())
      throw new Error(`${key} must be a whole number`);
  }
  const n = (key: string) => new Decimal(inputs[key]);
  // A supplier score can exceed 100 after the published bonuses. Do not silently
  // clamp it; the national cost component itself caps the resulting cost ratio.
  if (
    n('cost.weighted').gt(n('cost.base').mul('1.11')) ||
    n('assets.uae').gt(n('assets.total')) ||
    n('revenue.export').gt(n('revenue.total')) ||
    n('technology.itti').gt(1) ||
    !['0', '1'].includes(inputs['company.within_uae']) ||
    !['0', '1'].includes(inputs['sustainability.certification']) ||
    n('sustainability.policies').gt(4)
  )
    throw new Error(
      'Input totals or workbook eligibility bounds are inconsistent',
    );
  if (
    (n('emirati.count').isZero() && n('emirati.cost').gt(0)) ||
    (n('expat.count').isZero() && n('expat.cost').gt(0))
  )
    throw new Error(
      'Workforce cost requires a corresponding employee headcount',
    );
  return inputs;
}
