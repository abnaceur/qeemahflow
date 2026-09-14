import { createHash } from 'node:crypto';
import Decimal from 'decimal.js';
import {
  sourceUrl,
  ruleSet,
  type Requirement,
  type Finding,
} from '@qeemah/contracts';
export function checklist(
  type: string,
  profile: {
    hasExports?: boolean;
    hasEmployees?: boolean;
    hasSuppliers?: boolean;
  },
): Requirement[] {
  const rows: [string, string, string, boolean][] = [
    ['trade_licence', 'Trade licence', 'الرخصة التجارية', true],
    ['afs', 'Audited financial statements', 'القوائم المالية المدققة', true],
    [
      'trial_balance',
      'Trial balance & general ledger',
      'ميزان المراجعة ودفتر الأستاذ',
      true,
    ],
    [
      'procurement',
      'Supplier & procurement ledger',
      'سجل الموردين والمشتريات',
      !!profile.hasSuppliers,
    ],
    [
      'supplier_certificates',
      'Supplier ICV certificates',
      'شهادات القيمة الوطنية للموردين',
      !!profile.hasSuppliers,
    ],
    ['assets', 'Fixed-asset register', 'سجل الأصول الثابتة', true],
    [
      'wps',
      'WPS & MOHRE reports',
      'تقارير نظام حماية الأجور ووزارة الموارد البشرية',
      !!profile.hasEmployees,
    ],
    [
      'payroll',
      'Payroll & employee benefits',
      'الرواتب ومزايا الموظفين',
      !!profile.hasEmployees,
    ],
    ['revenue', 'Revenue evidence', 'مستندات الإيرادات', true],
    [
      'exports',
      'Export evidence & certificates of origin',
      'مستندات التصدير وشهادات المنشأ',
      !!profile.hasExports,
    ],
    [
      'industrial_licence',
      'Industrial licence',
      'الرخصة الصناعية',
      type === 'GOODS_MANUFACTURER',
    ],
    ['itti', 'ITTI assessment', 'تقييم التحول التكنولوجي الصناعي', false],
    [
      'sustainability',
      'Sustainability & ISO evidence',
      'مستندات الاستدامة وشهادات آيزو',
      false,
    ],
    ['training', 'Training expenses', 'نفقات التدريب', false],
  ];
  return rows.map(([key, en, ar, required]) => ({
    key,
    en,
    ar,
    required,
    source: sourceUrl,
  }));
}
export function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  return (
    '{' +
    Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => JSON.stringify(k) + ':' + canonical(v))
      .join(',') +
    '}'
  );
}
export const hash = (value: unknown) =>
  createHash('sha256').update(canonical(value)).digest('hex');
export function reconcile(left: string, right: string, tolerance = '0.01') {
  const delta = new Decimal(left).minus(right);
  return { delta: delta.toFixed(2), matches: delta.abs().lte(tolerance) };
}
export function validate(input: {
  requirements: Requirement[];
  documents: {
    id: string;
    requirementKey: string;
    status: string;
    version: number;
  }[];
  fields: {
    key: string;
    value: string;
    status: string;
    documentId: string;
    source: string;
  }[];
  entityName: string;
  periodEnd: string;
}): Finding[] {
  const results: Finding[] = [];
  const add = (
    id: string,
    pass: boolean,
    en: string,
    ar: string,
    fields: string[] = [],
    severity: 'BLOCKER' | 'WARNING' = 'BLOCKER',
  ) =>
    results.push({
      id,
      severity,
      outcome: pass ? 'PASS' : 'FAIL',
      en,
      ar,
      fields,
      source: sourceUrl,
    });
  const latest = new Map<string, (typeof input.documents)[number]>();
  for (const d of input.documents) {
    if (
      !latest.has(d.requirementKey) ||
      latest.get(d.requirementKey)!.version < d.version
    )
      latest.set(d.requirementKey, d);
  }
  for (const r of input.requirements.filter((r) => r.required))
    add(
      'required.' + r.key,
      ['UPLOADED', 'NEEDS_HUMAN_REVIEW', 'VALID'].includes(
        latest.get(r.key)?.status || '',
      ),
      r.en + ' evidence is present',
      `توفر مستندات ${r.ar}`,
    );
  const ids = new Set(
    [...latest.values()]
      .filter((d) => d.status !== 'QUARANTINED')
      .map((d) => d.id),
  );
  const fields = input.fields.filter((f) => ids.has(f.documentId));
  add(
    'review.material',
    fields.length > 0 &&
      fields.every((f) => f.status === 'APPROVED' || f.status === 'REJECTED'),
    'All material extracted values have been reviewed',
    'تمت مراجعة جميع القيم الجوهرية المستخرجة',
  );
  const approved = fields.filter((f) => f.status === 'APPROVED');
  const values = new Map(approved.map((f) => [f.key, f.value]));
  add(
    'fields.unique',
    new Set(approved.map((f) => f.key)).size === approved.length,
    'Approved field keys are unique across current evidence',
    'معرفات القيم المعتمدة فريدة في المستندات الحالية',
  );
  add(
    'evidence.anchors',
    approved.length > 0 && approved.every((f) => !!f.source),
    'Approved values have source references',
    'القيم المعتمدة مرتبطة بالمصادر',
  );
  add(
    'identity.entity',
    values.get('afs.entity_name') === input.entityName,
    'Financial statement entity matches the legal entity',
    'تطابق اسم المنشأة في القوائم المالية',
    ['afs.entity_name'],
  );
  add(
    'identity.period',
    values.get('afs.period_end') === input.periodEnd,
    'Financial statement period matches the case',
    'تطابق الفترة المالية',
    ['afs.period_end'],
  );
  for (const [left, right, en, ar] of [
    [
      'afs.total_cost',
      'ledger.total_cost',
      'Statement costs reconcile to ledger',
      'مطابقة التكاليف مع دفتر الأستاذ',
    ],
    [
      'afs.revenue',
      'revenue.total',
      'Statement revenue reconciles to revenue evidence',
      'مطابقة الإيرادات مع المستندات',
    ],
  ]) {
    let match = false;
    try {
      if (values.has(left) && values.has(right))
        match = reconcile(values.get(left)!, values.get(right)!).matches;
    } catch {
      /* Invalid decimals are a deterministic failure. */
    }
    add('reconcile.' + left, match, en, ar, [left, right]);
  }
  add(
    'rules.practitioner',
    false,
    'Eligibility rules and official workbook require practitioner verification',
    'تتطلب قواعد الأهلية والنموذج الرسمي مراجعة مختص',
  );
  return results;
}
export function calculate(): never {
  throw new Error('RULESET_DISABLED: ' + ruleSet.blockers.join('; '));
}
export function assertTransition(current: string, next: string) {
  const allowed: Record<string, string[]> = {
    DRAFT: ['COLLECTING', 'WITHDRAWN'],
    COLLECTING: ['EXTRACTION_REVIEW', 'WITHDRAWN'],
    EXTRACTION_REVIEW: ['VALIDATION', 'COLLECTING', 'WITHDRAWN'],
    VALIDATION: ['COMPANY_REVIEW', 'EXTRACTION_REVIEW', 'WITHDRAWN'],
    COMPANY_REVIEW: ['READY_TO_SHARE', 'RETURNED', 'WITHDRAWN'],
    READY_TO_SHARE: ['CB_REVIEW', 'WITHDRAWN'],
    CB_REVIEW: ['READY_FOR_OFFICIAL_PLATFORM', 'RETURNED', 'WITHDRAWN'],
    READY_FOR_OFFICIAL_PLATFORM: ['OFFICIAL_PROCESS_IN_PROGRESS', 'WITHDRAWN'],
    OFFICIAL_PROCESS_IN_PROGRESS: ['CERTIFIED', 'RETURNED', 'WITHDRAWN'],
    RETURNED: ['COLLECTING', 'WITHDRAWN'],
    CERTIFIED: ['EXPIRED'],
    WITHDRAWN: [],
    EXPIRED: [],
  };
  if (!allowed[current]?.includes(next)) throw new Error('INVALID_TRANSITION');
}
export * from './finance';
export * from './national-draft';
export * from './icv-inputs';
export * from './import-aggregates';
