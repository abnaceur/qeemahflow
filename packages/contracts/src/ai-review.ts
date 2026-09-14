import { z } from 'zod';
export const cbModels = ['qwen3.5:4b', 'phi4-mini:3.8b'] as const;
export const cbChecks = [
  'IDENTITY',
  'PERIOD',
  'REVISION',
  'ELIGIBILITY',
] as const;
export type CbCheck = (typeof cbChecks)[number];
export const aiReviewRequest = z
  .object({
    model: z.enum(cbModels).default('qwen3.5:4b'),
    locale: z.enum(['en', 'ar']).default('en'),
    check: z.enum(cbChecks).default('IDENTITY'),
  })
  .strict();
export const aiFinding = z
  .object({
    category: z.enum([
      'MISSING_EVIDENCE',
      'DOCUMENT_MISMATCH',
      'ELIGIBILITY_QUESTION',
      'CORRECTION_REVIEW',
      'READABILITY',
    ]),
    severity: z.enum(['INFO', 'REVIEW', 'HIGH']),
    title: z.string().min(3).max(160),
    detail: z.string().min(10).max(1500),
    suggestedQuestion: z.string().min(5).max(1500),
    citations: z
      .array(
        z
          .object({
            sourceId: z.string().max(150),
            quote: z.string().min(3).max(300),
          })
          .strict(),
      )
      .min(1)
      .max(4),
    ruleIds: z.array(z.string().max(150)).max(4),
    requiresHuman: z.literal(true),
  })
  .strict();
export const aiReviewOutput = z
  .object({
    assessment: z
      .enum([
        'REVIEW_REQUIRED',
        'NO_ISSUE_FOUND_IN_EXCERPTS',
        'INSUFFICIENT_EVIDENCE',
      ])
      .optional(),
    execution: z.enum(['MODEL', 'PREFLIGHT_ABSTENTION']).optional(),
    findings: z.array(aiFinding).max(8),
    limitations: z.array(z.string().min(3).max(500)).min(1).max(8),
  })
  .strict();
export const aiReviewDecision = z
  .object({
    index: z.number().int().min(0).max(7),
    decision: z.enum(['ACCEPT_NOTE', 'DISMISS', 'PUBLISH_QUERY']),
    note: z.string().trim().min(10).max(2000),
  })
  .strict();
