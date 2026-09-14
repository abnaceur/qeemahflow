/** September 2025 workbook translation. DISABLED for applications pending practitioner review.
 * Source hash: 7eac85d3f342e952ba595ddc3efee73a560d35dfa24b244a96ecb7f726feda90
 * Aggregate inputs must be independently reconciled and approved; these rules do not
 * determine procurement eligibility from an unsupported supplier classification.
 */
import type { Expression as E, FormulaDefinition } from './finance';
const n = (value: number | string): E => ({
  op: 'constant',
  value: String(value),
});
const i = (key: string): E => ({ op: 'input', key });
const op = (
  name: 'add' | 'subtract' | 'multiply' | 'divide' | 'min' | 'max',
  ...args: E[]
): E => ({ op: name, args });
const cond = (
  left: E,
  comparison: 'lt' | 'lte' | 'eq' | 'gte' | 'gt',
  right: E,
  yes: E,
  no: E,
): E => ({ op: 'if', left, comparison, right, yes, no });
const add = (...args: E[]) => op('add', ...args),
  mul = (...args: E[]) => op('multiply', ...args),
  div = (a: E, b: E) => cond(b, 'eq', n(0), n(0), op('divide', a, b)),
  sub = (a: E, b: E) => op('subtract', a, b),
  min = (a: E, b: E) => op('min', a, b),
  max = (a: E, b: E) => op('max', a, b);
export const officialWorkbookSource =
  'https://moiat.gov.ae/-/media/site/moiat/programs/icv-formula/icv-template-sep-2025-v1.ashx';
export function nationalDraft(
  companyType: 'GOODS_MANUFACTURER' | 'SERVICE_PROVIDER',
): FormulaDefinition {
  const a = i('assets.uae'),
    e = i('emirati.cost'),
    x = i('expat.count'),
    itti = i('technology.itti');
  const cost = mul(
    n(50),
    min(
      n(1),
      div(
        add(i('cost.weighted'), e, mul(n('.6'), i('expat.cost'))),
        add(i('cost.base'), e, i('expat.cost')),
      ),
    ),
  );
  const investmentBase = mul(n(10), div(a, i('assets.total')));
  const investmentTopup = cond(
    a,
    'gte',
    n(150000000),
    n(15),
    cond(
      a,
      'gte',
      n(100000000),
      add(n(10), div(sub(a, n(100000000)), n(10000000))),
      cond(
        a,
        'gte',
        n(50000000),
        add(n(5), div(sub(a, n(50000000)), n(10000000))),
        cond(a, 'gt', n(5000000), div(sub(a, n(5000000)), n(9000000)), n(0)),
      ),
    ),
  );
  // Deliberately follows H6 as published, including the >200k threshold; no smoothing.
  const emiratisation = cond(
    e,
    'gt',
    n(200000),
    add(n(2), min(n(13), mul(div(e, n(1000000)), div(n(13), n('19.8'))))),
    cond(e, 'gt', n(0), n(2), n(0)),
  );
  const expatriates = cond(
    x,
    'lt',
    n(1),
    n(0),
    cond(
      x,
      'eq',
      n(1),
      n(1),
      cond(
        x,
        'lt',
        n(5),
        mul(x, n('.5')),
        cond(
          x,
          'eq',
          n(5),
          n(3),
          cond(
            x,
            'eq',
            n(6),
            n(4),
            cond(
              x,
              'lte',
              n(44),
              add(mul(x, div(n(2), n(44))), n(4)),
              cond(
                x,
                'lte',
                n(50),
                n(6),
                cond(
                  x,
                  'lte',
                  n(200),
                  min(add(mul(x, div(n(3), n(149))), n(6)), n(9)),
                  n(10),
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  );
  const bonus = min(
    n(5),
    add(
      cond(
        i('company.within_uae'),
        'eq',
        n(1),
        mul(div(i('revenue.export'), i('revenue.total')), n(5)),
        n(0),
      ),
      mul(div(i('emirati.count'), n(100)), n(5)),
      max(
        n(0),
        mul(
          div(sub(a, i('assets.previous_uae')), i('assets.previous_uae')),
          n(5),
        ),
      ),
    ),
  );
  const band = (lo: string, hi: string, value: number, otherwise: E): E =>
    cond(
      itti,
      'gte',
      n(lo),
      cond(itti, 'lte', n(hi), n(value), otherwise),
      otherwise,
    );
  const technology = band(
    '0',
    '.2999',
    0,
    band('.3', '.3999', 3, band('.4', '.5999', 4, band('.6', '1', 5, n(0)))),
  );
  const sustainability =
    companyType === 'GOODS_MANUFACTURER'
      ? add(technology, i('sustainability.certification'))
      : add(
          mul(i('sustainability.policies'), n('.5')),
          i('sustainability.certification'),
        );
  const definitions: [string, string, string, E, string][] = [
    [
      'cost',
      'Eligible cost contribution',
      'مساهمة التكاليف المؤهلة',
      cost,
      companyType === 'GOODS_MANUFACTURER'
        ? 'Page 2 - GOODS Manufactured!N4'
        : 'Page 3 -Third party spend!C4',
    ],
    [
      'investment-base',
      'UAE asset share',
      'حصة الأصول الإماراتية',
      investmentBase,
      'Page 1 - ICV Summary!L31',
    ],
    [
      'investment-growth',
      'Investment tier',
      'شريحة الاستثمار',
      investmentTopup,
      'Page 4  - Investment!F504',
    ],
    [
      'emiratisation',
      'Emiratisation',
      'التوطين',
      emiratisation,
      'Page 5 -Emiratization!H6',
    ],
    [
      'expatriates',
      'Expatriate contribution',
      'مساهمة المقيمين',
      expatriates,
      'Page 6 - Expatriates!F5',
    ],
    [
      'bonus',
      'ICV bonus',
      'مكافأة القيمة الوطنية',
      bonus,
      'Page 1 - ICV Summary!G35',
    ],
    [
      'sustainability',
      'Technology and sustainability',
      'التكنولوجيا والاستدامة',
      sustainability,
      'Page 8 - AT and Sustainability!' +
        (companyType === 'GOODS_MANUFACTURER' ? 'Z18' : 'Z42'),
    ],
  ];
  return {
    companyType,
    rounding: 4,
    maximumScore: companyType === 'GOODS_MANUFACTURER' ? 111 : 108,
    components: definitions.map(([id, name, nameAr, expression, cell]) => ({
      id,
      name,
      nameAr,
      expression,
      source: officialWorkbookSource + '#' + encodeURIComponent(cell),
    })),
    fixtures: [],
    workbookHash:
      '7eac85d3f342e952ba595ddc3efee73a560d35dfa24b244a96ecb7f726feda90',
    practitioner: null,
  };
}
