import {
  checklist,
  validate,
  verifyFixtures,
  calculateDefinition,
  validateIcvInputs,
  icvInputKeys,
  type FormulaDefinition,
} from '@qeemah/rules';
import { sourceUrl, type Finding } from '@qeemah/contracts';
import { z } from 'zod';
import { db, type Tx } from './database';
import { access, cleanDocument } from './access';
import Decimal from 'decimal.js';
export type FullCase = Awaited<ReturnType<typeof access>>;
export async function activeFormula(
  tx: Tx = db,
  companyType?: string,
  periodEnd?: string,
) {
  const resource = await tx.regulatoryResource.findFirst({
    where: {
      kind: 'FORMULA',
      status: periodEnd
        ? { in: ['ACTIVE', 'SUPERSEDED', 'REVOKED'] }
        : 'ACTIVE',
      ...(periodEnd ? { effectiveFrom: { lte: periodEnd } } : {}),
      ...(companyType
        ? { metadata: { path: ['companyType'], equals: companyType } }
        : {}),
    },
    orderBy: [{ effectiveFrom: 'desc' }, { retrievedAt: 'desc' }],
  });
  // Withdrawal must not silently fall back to an older rule for the same period.
  return resource?.status === 'REVOKED' ? null : resource;
}
export function usableField(c: FullCase, f: FullCase['fields'][number]) {
  if (!f.method.startsWith('approved-import/')) return true;
  const id = /^Import ([0-9a-f-]{36}),/i.exec(f.source)?.[1];
  return (
    !!id &&
    c.imports.some(
      (i) =>
        i.id === id && i.status === 'APPROVED' && i.documentId === f.documentId,
    )
  );
}
export function approvedInputs(c: FullCase) {
  const currentDocs = new Map<string, string>();
  for (const d of c.documents) {
    if (!currentDocs.has(d.requirementKey))
      currentDocs.set(d.requirementKey, cleanDocument(d) ? d.id : '');
  }
  const fields = c.fields.filter(
    (f) =>
      f.status === 'APPROVED' &&
      usableField(c, f) &&
      [...currentDocs.values()].includes(f.documentId),
  );
  const inputs: Record<string, string> = {};
  for (const f of fields) {
    if (f.key in inputs) throw new Error('Ambiguous approved input: ' + f.key);
    inputs[f.key] = f.value;
  }
  return inputs;
}
export async function validateCase(
  c: FullCase,
  tx: Tx = db,
): Promise<Finding[]> {
  const base = validate({
    requirements: checklist(c.entity.companyType, c.profile as any),
    documents: c.documents,
    fields: c.fields.filter((f) => usableField(c, f)),
    entityName: c.entity.name,
    periodEnd: c.periodEnd,
  });
  const add = (
    id: string,
    pass: boolean,
    en: string,
    ar: string,
    fields: string[] = [],
    severity: 'BLOCKER' | 'WARNING' = 'BLOCKER',
  ) =>
    base.push({
      id,
      severity,
      outcome: pass ? 'PASS' : 'FAIL',
      en,
      ar,
      fields,
      source: sourceUrl,
    });
  let values: Record<string, string> = {};
  try {
    values = approvedInputs(c);
  } catch {
    add(
      'fields.ambiguous',
      false,
      'Resolve duplicate approved input keys',
      'عالج تكرار معرفات القيم المعتمدة',
    );
  }
  const profile = c.profile as any;
  const eligibility = profile.eligibilityReview;
  const eligibilityCurrent =
    eligibility?.caseVersion === c.version &&
    c.engagements.some(
      (e) =>
        e.cbTenantId === eligibility.cbTenantId &&
        e.status === 'ACTIVE' &&
        e.expiresAt > new Date(),
    ) &&
    c.documents.some(
      (d) => d.id === eligibility.evidenceId && cleanDocument(d),
    );
  const entityAge = c.entity.establishedAt
    ? (new Date(c.periodEnd).getTime() -
        new Date(c.entity.establishedAt).getTime()) /
      86400000
    : Infinity;
  const newCompany =
    entityAge >= 0 &&
    entityAge < 304 &&
    values['afs.management_months'] !== undefined &&
    Number(values['afs.management_months']) >= 0 &&
    Number(values['afs.management_months']) <= 9;
  const periodYear = Number(c.periodEnd.slice(0, 4));
  const certificationYear = Number(
    profile.certificationYear || new Date().getFullYear(),
  );
  add(
    'afs.age',
    certificationYear - periodYear <= 2 && certificationYear >= periodYear,
    'Statements must fall within permitted certification-year age',
    'يجب أن تكون القوائم ضمن العمر المسموح لسنة التصديق',
    ['afs.period_end'],
  );
  add(
    'afs.issue_date',
    z.iso.date().safeParse(values['afs.issue_date']).success &&
      values['afs.issue_date'] >= c.periodEnd &&
      values['afs.issue_date'] <= new Date().toISOString().slice(0, 10),
    'Confirm audited-statement issue date',
    'أكد تاريخ إصدار القوائم المدققة',
    ['afs.issue_date'],
  );
  add(
    'afs.audit',
    values['afs.audited'] === 'true' || newCompany,
    'Audited statements or documented new-company exception',
    'قوائم مدققة أو استثناء موثق للشركة الجديدة',
    ['afs.audited', 'afs.management_months'],
  );
  if (profile.privateCompany !== false && c.periodEnd > '2024-12-31')
    add(
      'afs.standalone',
      values['afs.standalone'] === 'true',
      'Standalone audited statements required for applicable periods',
      'قوائم مدققة مستقلة مطلوبة للفترات المنطبقة',
      ['afs.standalone'],
    );
  if (profile.privateCompany !== false)
    add(
      'nafis.partners',
      values['company.nafis_partner'] === 'true',
      'Confirm Nafis partner registration for private company',
      'أكد تسجيل الشركة الخاصة كشريك في نافس',
      ['company.nafis_partner'],
    );
  for (const r of c.requirements) {
    const latest = c.documents.find((d) => d.requirementKey === r.key);
    const linked = latest && r.documentId === latest.id;
    const finding = base.find((f) => f.id === 'required.' + r.key);
    if (r.status === 'WAIVED') {
      const approved =
        eligibilityCurrent && eligibility.waiverKeys?.includes(r.key);
      if (finding) finding.outcome = approved ? 'PASS' : 'FAIL';
      add(
        'override.' + r.key,
        !!approved,
        'Waiver proposed; practitioner eligibility approval is required: ' +
          r.reason,
        'استثناء معتمد: ' + r.reason,
        [],
        'BLOCKER',
      );
    } else if (r.status === 'NOT_APPLICABLE') {
      if (finding) finding.outcome = 'FAIL';
    } else if (r.status === 'VALID') {
      add(
        'review.' + r.key,
        !!linked &&
          cleanDocument(latest!) &&
          (!r.expiresAt || r.expiresAt >= c.periodEnd),
        'Human evidence review applies to current version: ' + r.key,
        'مراجعة المستند تنطبق على الإصدار الحالي: ' + r.key,
      );
    } else if (['EXPIRED', 'INCONSISTENT'].includes(r.status))
      add(
        'review.' + r.key,
        false,
        'Resolve ' + r.status.toLowerCase() + ' evidence: ' + r.key,
        'عالج المستند غير المتسق أو المنتهي: ' + r.key,
      );
  }
  for (const imp of c.imports.filter(
    (i) => !['SUPERSEDED', 'REJECTED'].includes(i.status),
  )) {
    add(
      'import.review.' + imp.id,
      imp.status === 'APPROVED' && (imp.errors as any[]).length === 0,
      'Review and resolve ' + imp.kind.toLowerCase() + ' import',
      'راجع الاستيراد وعالج أخطاءه: ' + imp.kind,
    );
  }
  const supplierImport = c.imports.filter(
    (i) => i.kind === 'PROCUREMENT' && i.status === 'APPROVED',
  );
  for (const imp of supplierImport) {
    const rows = imp.rows as any[];
    add(
      'supplier.certificates.' + imp.id,
      rows.every(
        (r) =>
          !r.icvScore ||
          (z.iso.date().safeParse(r.certificateExpiry).success &&
            r.certificateExpiry >= c.periodEnd),
      ),
      'Supplier certificates cover the claimed financial period',
      'تغطي شهادات الموردين الفترة المالية المطلوبة',
    );
    add(
      'procurement.exclusions.' + imp.id,
      rows.every((r) => r.excluded === 'true' || r.excluded === 'false'),
      'Explicitly classify procurement exclusions',
      'صنّف استبعادات المشتريات صراحةً',
    );
  }
  if (profile.hasEmployees) {
    add(
      'wps.evidence',
      c.documents.some((d) => d.requirementKey === 'wps' && cleanDocument(d)),
      'WPS/MOHRE evidence present',
      'توفر مستندات حماية الأجور والموارد البشرية',
    );
  }
  if (profile.hasExports)
    add(
      'exports.evidence',
      c.documents.some(
        (d) => d.requirementKey === 'exports' && cleanDocument(d),
      ),
      'Export and origin evidence present',
      'توفر مستندات التصدير والمنشأ',
    );
  const active = await activeFormula(tx, c.entity.companyType, c.periodEnd);
  if (active) {
    const gate = base.find((f) => f.id === 'rules.practitioner');
    if (gate) gate.outcome = 'PASS';
    if ((active.metadata as any).companyType) {
      add(
        'eligibility.practitioner',
        !!eligibilityCurrent,
        'Assigned CB must attest the eligibility matrix and reconciliation for this case version',
        'يلزم اعتماد جهة التصديق للأهلية والمطابقة للإصدار الحالي',
      );
      try {
        validateIcvInputs(values);
      } catch (error) {
        add(
          'inputs.domain',
          false,
          (error as Error).message,
          'تحقق من قيم المدخلات وحدودها',
        );
      }
      try {
        const costs = new Decimal(values['cost.base'])
          .plus(values['emirati.cost'])
          .plus(values['expat.cost'])
          .plus(values['procurement.excluded'] || '0');
        add(
          'cost.reconciliation',
          costs.minus(values['afs.total_cost']).abs().lte('0.01'),
          'Eligible cost base and payroll must reconcile to audited costs; resolve exclusions explicitly',
          'طابق التكاليف والرواتب مع القوائم المدققة',
          ['cost.base', 'emirati.cost', 'expat.cost', 'afs.total_cost'],
        );
      } catch {
        add(
          'cost.reconciliation',
          false,
          'Approved audited costs and cost schedules required',
          'يلزم اعتماد التكاليف والجداول',
        );
      }
    }
  }
  // Arithmetic controls remain decimal based; no AI interpretation can override results.
  for (const [key, value] of Object.entries(values)) {
    if (/\.(total|total_cost|revenue)$/.test(key)) {
      let valid = false;
      try {
        const n = new Decimal(value);
        valid = n.isFinite() && n.gte(0);
      } catch {
        /* deterministic failure */
      }
      add(
        'amount.' + key,
        valid,
        'Valid nonnegative AED amount: ' + key,
        'قيمة مالية صحيحة غير سالبة: ' + key,
        [key],
      );
    }
  }
  return base;
}
export function formulaActivationErrors(
  metadata: FormulaDefinition,
  workbook: {
    checksum: string;
    status: string;
    kind: string;
    objectKey: string | null;
  } | null,
  historical = false,
) {
  const errors: string[] = [];
  if (
    !metadata.practitioner?.name ||
    !metadata.practitioner?.reference ||
    !z.iso.date().safeParse(metadata.practitioner?.approvedAt).success
  )
    errors.push('Named practitioner attestation and date required');
  if (
    !workbook ||
    !(historical ? ['ACTIVE', 'SUPERSEDED'] : ['ACTIVE']).includes(
      workbook.status,
    ) ||
    workbook.kind !== 'WORKBOOK' ||
    !workbook.objectKey ||
    workbook.checksum !== metadata.workbookHash
  )
    errors.push('Approved official workbook with matching checksum required');
  if (metadata.fixtures.length < 2)
    errors.push('At least two official workbook reference fixtures required');
  if (verifyFixtures(metadata).some((f) => !f.pass))
    errors.push('Reference fixture parity failed');
  if (metadata.companyType) {
    const mappings = metadata.cellMappings || [];
    if (icvInputKeys.some((key) => !mappings.some((m) => m.key === key)))
      errors.push(
        'Practitioner-reviewed workbook mappings required for every national ICV input',
      );
    if (
      new Set(mappings.map((m) => `${m.sheet}!${m.cell.toUpperCase()}`))
        .size !== mappings.length ||
      new Set(mappings.map((m) => m.key)).size !== mappings.length
    )
      errors.push('Workbook mappings must have unique inputs and target cells');
    if (metadata.fixtures.length < 8)
      errors.push(
        'National formula requires at least eight practitioner-reviewed boundary/parity fixtures',
      );
    for (const fixture of metadata.fixtures) {
      try {
        validateIcvInputs(fixture.inputs);
      } catch {
        errors.push('Invalid domain inputs in fixture: ' + fixture.name);
      }
    }
  }
  return errors;
}
export { calculateDefinition };
