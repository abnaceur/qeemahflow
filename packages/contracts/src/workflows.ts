import { z } from 'zod';
import { aiReviewRequest, aiReviewDecision } from './ai-review';
export const workflowInputs = {
  AiReviewRequest: aiReviewRequest,
  AiReviewDecision: aiReviewDecision,
  PocTerms: z
    .object({ accepted: z.literal(true), version: z.literal('poc-2026-09-09') })
    .strict(),
  Invitation: z.object({
    email: z.email(),
    role: z.enum([
      'PREPARER',
      'REVIEWER',
      'SIGNATORY',
      'AUDITOR',
      'CB_ADMIN',
      'CB_REVIEWER',
    ]),
  }),
  MemberUpdate: z
    .object({
      role: z.enum([
        'OWNER',
        'PREPARER',
        'REVIEWER',
        'SIGNATORY',
        'AUDITOR',
        'CB_ADMIN',
        'CB_REVIEWER',
      ]),
      active: z.boolean(),
    })
    .strict(),
  WorkspaceUpdate: z.object({
    name: z.string().min(2).max(160),
    retentionDays: z.number().int().min(1).max(3650),
  }),
  WorkspaceSwitch: z.object({ membershipId: z.uuid() }),
  Import: z
    .object({
      documentId: z.uuid(),
      sheet: z.string().min(1),
      kind: z.enum([
        'LEDGER',
        'PROCUREMENT',
        'PAYROLL',
        'ASSETS',
        'REVENUE',
        'MANUFACTURING',
      ]),
      mapping: z.record(z.string(), z.number().int().min(0).max(99)),
      templateName: z.string().min(2).max(100).optional(),
    })
    .strict(),
  ImportReview: z.object({ decision: z.enum(['APPROVED', 'REJECTED']) }),
  Profile: z
    .object({
      hasEmployees: z.boolean(),
      hasSuppliers: z.boolean(),
      hasExports: z.boolean(),
      privateCompany: z.boolean(),
      certificationYear: z.number().int().min(2020).max(2100),
      establishedAt: z.iso.date().optional(),
    })
    .strict(),
  RequirementReview: z
    .object({
      status: z.enum([
        'VALID',
        'EXPIRED',
        'INCONSISTENT',
        'NEEDS_HUMAN_REVIEW',
        'NOT_APPLICABLE',
        'WAIVED',
      ]),
      reason: z.string().min(10).max(1000),
      documentId: z.uuid().optional(),
      expiresAt: z.iso.date().optional(),
    })
    .strict(),
  SnapshotDecision: z
    .object({
      decision: z.enum(['APPROVE', 'RETURN', 'SIGN', 'CB_COMPLETE']),
      declaration: z.string().min(20).max(2000),
    })
    .strict(),
  Assignment: z.object({ reviewerId: z.uuid() }),
  CertificateVerification: z
    .object({
      reference: z.string().trim().min(10).max(500),
      evidenceId: z.uuid(),
      verificationUrl: z.url().refine((v) => {
        const u = new URL(v);
        return u.protocol === 'https:' && !u.username && !u.password;
      }),
      confirmed: z.literal(true),
    })
    .strict(),
  OfficialStatus: z.object({
    stage: z.enum([
      'BIDDING',
      'QUOTATIONS_RECEIVED',
      'ENGAGED',
      'SUBMITTED',
      'UNDER_REVIEW',
    ]),
    reference: z.string().min(3).max(500),
  }),
  Hold: z.object({ hold: z.boolean(), reason: z.string().min(10).max(1000) }),
  Deletion: z.object({ reason: z.string().min(10).max(1000) }),
  Withdraw: z.object({ reason: z.string().min(10).max(500) }),
  Simulation: z.object({
    changes: z.record(z.string(), z.string().regex(/^\d{1,15}(\.\d{1,4})?$/)),
  }),
  Resource: z
    .object({
      kind: z.enum(['GUIDELINE', 'DIRECTORY', 'FORMULA']),
      name: z.string().min(3).max(160),
      url: z.url(),
      checksum: z.string().regex(/^[a-f0-9]{64}$/),
      version: z.string().min(1).max(50),
      effectiveFrom: z.iso.date(),
      metadata: z.record(z.string(), z.unknown()),
    })
    .strict(),
  ResourceApproval: z.object({ note: z.string().min(20).max(2000) }),
  Revocation: z
    .object({ reason: z.string().trim().min(20).max(2000) })
    .strict(),
  EligibilityReview: z
    .object({
      evidenceId: z.uuid(),
      reference: z.string().trim().min(20).max(2000),
      waiverKeys: z.array(z.string()).max(100),
      confirmed: z.literal(true),
    })
    .strict(),
} as const;
export const workflowInputMap: Record<string, keyof typeof workflowInputs> = {
  'POST icv-cases/:id/ai-reviews': 'AiReviewRequest',
  'POST ai-reviews/:id/decisions': 'AiReviewDecision',
  'POST auth/terms': 'PocTerms',
  'POST invitations': 'Invitation',
  'PATCH memberships/:id': 'MemberUpdate',
  'PATCH tenants/current': 'WorkspaceUpdate',
  'POST workspaces/switch': 'WorkspaceSwitch',
  'POST icv-cases/:id/imports': 'Import',
  'PATCH imports/:id': 'ImportReview',
  'PATCH icv-cases/:id/profile': 'Profile',
  'PATCH icv-cases/:id/requirements/:key': 'RequirementReview',
  'POST snapshots/:id/decision': 'SnapshotDecision',
  'PATCH engagements/:id/assignment': 'Assignment',
  'POST certificates/:id/verify': 'CertificateVerification',
  'POST certificates/:id/revoke': 'Revocation',
  'POST icv-cases/:id/eligibility-review': 'EligibilityReview',
  'POST admin/resources/:id/revoke': 'Revocation',
  'PATCH icv-cases/:id/official-status': 'OfficialStatus',
  'PATCH icv-cases/:id/legal-hold': 'Hold',
  'POST icv-cases/:id/deletion-requests': 'Deletion',
  'POST icv-cases/:id/withdraw': 'Withdraw',
  'POST scenarios/:id/calculate': 'Simulation',
  'POST admin/resources': 'Resource',
  'POST admin/resources/:id/approve': 'ResourceApproval',
};
export const domainEventSchema = z
  .object({
    schemaVersion: z.literal('1.0'),
    eventId: z.uuid(),
    tenantId: z.uuid(),
    topic: z.string().regex(/^[a-z_]+(\.[a-z_]+)+$/),
    occurredAt: z.iso.datetime(),
    payload: z.object({ targetId: z.string(), caseId: z.uuid().nullable() }),
  })
  .strict();
