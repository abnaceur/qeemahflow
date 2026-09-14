import { z } from 'zod';
export const roles = [
  'OWNER',
  'PREPARER',
  'REVIEWER',
  'SIGNATORY',
  'CB_ADMIN',
  'CB_REVIEWER',
  'AUDITOR',
  'PLATFORM_ADMIN',
] as const;
export type Role = (typeof roles)[number];
export const states = [
  'DRAFT',
  'COLLECTING',
  'EXTRACTION_REVIEW',
  'VALIDATION',
  'COMPANY_REVIEW',
  'READY_TO_SHARE',
  'CB_REVIEW',
  'READY_FOR_OFFICIAL_PLATFORM',
  'OFFICIAL_PROCESS_IN_PROGRESS',
  'CERTIFIED',
  'RETURNED',
  'WITHDRAWN',
  'EXPIRED',
] as const;
export type CaseState = (typeof states)[number];
export const companyTypes = ['SERVICE_PROVIDER', 'GOODS_MANUFACTURER'] as const;
export const emirates = [
  'Abu Dhabi',
  'Dubai',
  'Sharjah',
  'Ajman',
  'Umm Al Quwain',
  'Ras Al Khaimah',
  'Fujairah',
] as const;
export const entitySchema = z
  .object({
    name: z.string().trim().min(2).max(160),
    licence: z.string().trim().min(2).max(60),
    emirate: z.enum(emirates),
    legalForm: z.string().trim().min(2).max(80),
    companyType: z.enum(companyTypes),
    industrialLicence: z.string().max(80).optional(),
    representative: z.string().trim().min(2).max(120),
  })
  .strict()
  .refine(
    (v) => v.companyType !== 'GOODS_MANUFACTURER' || !!v.industrialLicence,
    {
      message: 'Industrial licence required for manufacturer',
      path: ['industrialLicence'],
    },
  );
export const dateSchema = z.iso.date();
export const caseSchema = z
  .object({
    entityId: z.uuid(),
    periodStart: dateSchema,
    periodEnd: dateSchema,
    hasExports: z.boolean().default(false),
    hasEmployees: z.boolean().default(true),
    hasSuppliers: z.boolean().default(true),
  })
  .strict()
  .refine((v) => v.periodEnd > v.periodStart, {
    message: 'End must follow start',
  });
export const fieldSchema = z
  .object({
    documentId: z.uuid(),
    key: z
      .string()
      .min(1)
      .max(100)
      .regex(/^[a-z][a-z0-9_.]*$/),
    value: z.string().trim().min(1).max(500),
    source: z.string().trim().min(2).max(200),
  })
  .strict();
export const reviewSchema = z
  .object({
    status: z.enum(['APPROVED', 'REJECTED']),
    value: z.string().trim().min(1).max(500),
    reason: z.string().trim().min(3).max(500),
    version: z.number().int().positive(),
  })
  .strict();
export const consentSchema = z
  .object({
    cbTenantId: z.uuid(),
    consent: z.literal(true),
    purpose: z.string().trim().min(10).max(500),
    days: z.number().int().min(1).max(90),
  })
  .strict();
export const scenarioSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    targetYear: z.number().int().min(2025).max(2100),
    assumptions: z.object({
      uaeProcurement: z.string().regex(/^\d{1,12}(\.\d{1,2})?$/),
      emiratiHires: z.number().int().min(0).max(10000),
      budget: z.string().regex(/^\d{1,12}(\.\d{1,2})?$/),
      months: z.number().int().min(1).max(60),
    }),
  })
  .strict();
export const certificateSchema = z
  .object({
    origin: z
      .enum(['EXISTING_EXTERNAL', 'WORKFLOW'])
      .default('EXISTING_EXTERNAL'),
    replacesId: z.uuid().optional(),
    documentId: z.uuid(),
    number: z.string().trim().min(2).max(100),
    score: z
      .string()
      .regex(/^\d{1,3}(\.\d{1,4})?$/)
      .refine(
        (v) => Number(v) <= 111,
        'Score exceeds the current workbook component bounds',
      ),
    issuer: z.string().trim().min(3).max(150),
    issueDate: dateSchema,
    expiryDate: dateSchema,
  })
  .strict()
  .refine((v) => v.expiryDate > v.issueDate, {
    message: 'Expiry must follow issue date',
  })
  .refine((v) => v.issueDate <= new Date().toISOString().slice(0, 10), {
    message: 'Issue date cannot be in the future',
  });
export const sourceUrl =
  'https://moiat.gov.ae/-/media/site/moiat/programs/icv-formula/icv-supplier-certification-guidelines-sep-2025-v1.ashx';
export const ruleSet = {
  id: 'national_icv_sep_2025_v1',
  version: '0.1.0-draft',
  status: 'DISABLED',
  sourceUrl,
  sourceHash:
    '5fd841bdd42ae9f91f798c4c617396c8fe711b0fa3f0df0f9a55fa3e514a246f',
  retrievedAt: '2026-09-09',
  blockers: [
    'Official workbook version and reference-fixture parity not verified',
    'Two distinct practitioner/admin approvals not recorded',
  ],
} as const;
export const estimateLabel =
  'Estimated ICV score — not an official certificate score';
export type Actor = {
  termsRequired?: boolean;
  id: string;
  name: string;
  tenantId: string;
  tenantName: string;
  role: Role;
  requestId: string;
  kind: string;
};
export type Requirement = {
  key: string;
  en: string;
  ar: string;
  required: boolean;
  source: string;
};
export type Finding = {
  id: string;
  severity: 'BLOCKER' | 'WARNING';
  outcome: 'PASS' | 'FAIL';
  en: string;
  ar: string;
  fields: string[];
  source: string;
};
export const eventSchema = z.object({
  schemaVersion: z.literal('1.0'),
  id: z.uuid(),
  tenantId: z.uuid(),
  topic: z.string(),
  occurredAt: z.iso.datetime(),
  payload: z.record(z.string(), z.unknown()),
});
export const extractionOutputSchema = z.object({
  tables: z
    .array(
      z.object({
        sheet: z.string(),
        headers: z.array(z.string().nullable()),
        rows: z.array(z.array(z.string().nullable())),
      }),
    )
    .optional(),
  pages: z.array(z.record(z.string(), z.unknown())).optional(),
  schemaVersion: z.literal('1.0'),
  processor: z.string(),
  status: z.enum(['COMPLETED', 'NEEDS_HUMAN_REVIEW']),
  fields: z
    .array(
      z.object({
        key: z.string(),
        value: z.string().nullable(),
        source: z.string(),
        confidence: z.number().min(0).max(1),
        coordinates: z.record(z.string(), z.unknown()).optional(),
      }),
    )
    .max(10000),
});

export * from './administration';
export * from './ai-review';
