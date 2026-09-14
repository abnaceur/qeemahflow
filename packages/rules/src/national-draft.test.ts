import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { nationalDraft } from './national-draft';
import { calculateDefinition } from './finance';
const reference = JSON.parse(
  readFileSync('fixtures/synthetic/official-workbook-parity.json', 'utf8'),
);
describe('Disabled September 2025 translation: official workbook parity', () => {
  for (const f of reference.fixtures)
    it(f.name, () => {
      const definition = nationalDraft(f.companyType);
      expect(definition.workbookHash).toBe(f.workbookHash);
      expect(definition.practitioner).toBeNull();
      expect(calculateDefinition(definition, f.inputs).score).toBe(f.expected);
    });
});
it('preserves explicit ITTI bands and gaps from workbook Z16', () => {
  const fixture = reference.fixtures.find(
    (f: any) => f.companyType === 'GOODS_MANUFACTURER',
  );
  for (const [input, expected] of [
    ['0.2999', '0.0000'],
    ['0.29995', '0.0000'],
    ['0.3', '3.0000'],
    ['0.39995', '0.0000'],
    ['0.4', '4.0000'],
    ['0.59995', '0.0000'],
    ['0.6', '5.0000'],
    ['1', '5.0000'],
    ['1.01', '0.0000'],
  ]) {
    const result = calculateDefinition(nationalDraft('GOODS_MANUFACTURER'), {
      ...fixture.inputs,
      'technology.itti': input,
      'sustainability.certification': '0',
    });
    expect(
      result.components.find((c) => c.id === 'sustainability')?.value,
    ).toBe(expected);
  }
});
