import { z } from 'zod';
export const pageQuery = z.object({
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export const cbOnboardingInput = z
  .object({
    name: z.string().trim().min(3).max(160),
    email: z.email(),
    directoryResourceId: z.uuid(),
    directoryBodyName: z.string().trim().min(3).max(200),
    verificationReference: z.string().trim().min(10).max(1000),
  })
  .strict();
export const supportRequestInput = z
  .object({
    caseId: z.uuid(),
    reason: z.string().trim().min(10).max(1000),
    hours: z.number().int().min(1).max(24),
  })
  .strict();
export const supportDecisionInput = z
  .object({ decision: z.enum(['APPROVE', 'DECLINE', 'REVOKE']) })
  .strict();
export const auditQuery = pageQuery.extend({
  action: z.string().trim().max(100).optional(),
  tenantId: z.uuid().optional(),
  actorId: z.string().max(100).optional(),
  from: z.iso.datetime().optional(),
  to: z.iso.datetime().optional(),
});
export const adminInputs = {
  CBOnboardingInput: cbOnboardingInput,
  SupportRequestInput: supportRequestInput,
  SupportDecisionInput: supportDecisionInput,
};
export const adminInputMap: Record<string, string> = {
  'POST admin/organisations': 'CBOnboardingInput',
  'POST admin/support': 'SupportRequestInput',
  'POST support-grants/:id/decision': 'SupportDecisionInput',
};
