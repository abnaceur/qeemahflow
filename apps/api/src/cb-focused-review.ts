import { z } from 'zod';
import { type CbCheck } from '@qeemah/contracts';
import {
  validateReviewOutput,
  type ReviewSource,
  type ReviewClause,
} from './cb-review-skill';

export type FocusedContext = {
  sources: ReviewSource[];
  references: ReviewClause[];
  limitations: string[];
  check?: CbCheck;
};
export const focusedAnswer = z
  .object({
    outcome: z.enum(['DIFFERENCE', 'NO_DIFFERENCE', 'INSUFFICIENT_EVIDENCE']),
    leftId: z.string(),
    rightId: z.string(),
    ruleIds: z.array(z.string()).max(2),
  })
  .strict();

export const checkInstructions: Record<CbCheck, string> = {
  IDENTITY:
    'Compare the COMPANY NAME in the case manifest against the company named in CURRENT evidence. Ignore revenue and period differences. Different legal names need review; do not assume differently named companies are the same entity.',
  PERIOD:
    'Compare the REPORTING PERIOD in the case manifest against the period covered by CURRENT financial evidence. A signature date or invoice date alone is not a reporting period. Different reporting years need review. Ignore company-name differences.',
  REVISION:
    'Compare CURRENT and PREVIOUS evidence for the SAME requirement. Flag a substantive changed fact; a version number alone is not a discrepancy. Never compare unrelated requirements.',
  ELIGIBILITY:
    'Identify only a potential eligibility question supported by CURRENT evidence AND a supplied approved rule clause. Do not grant eligibility. Without an applicable clause, abstain.',
};

export function focusedInput(context: FocusedContext) {
  const check = context.check || 'IDENTITY';
  const usable = context.sources.filter(
    (s) => !s.extractionWarning && (check === 'REVISION' || !s.historical),
  );
  const passages = usable
    .flatMap((source) => {
      // Exact substrings, no OCR repair or normalisation masquerading as a quote.
      // Do not split identifiers, decimal values or filenames at periods.
      const spans = source.text.split(/\r?\n/);
      return spans.flatMap((span) => {
        const result = [];
        for (let i = 0; i < span.length; i += 240) {
          const quote = span.slice(i, i + 240);
          if (quote.trim().length >= 3)
            result.push({
              sourceId: source.id,
              quote,
              historical: source.historical,
              requirementKey: source.requirementKey,
            });
        }
        return result;
      });
    })
    .filter((span) => {
      if (check === 'IDENTITY')
        return span.sourceId === 'case-manifest'
          ? /^(?:Company(?: name)?\s*:|Entity name\s*:|اسم الشركة\s*:)/iu.test(
              span.quote.trim(),
            )
          : /\b(?:company|entity[_ .-]?name|LLC|LTD|FZE|FZCO|PJSC)\b|شرك|اسم/iu.test(
              span.quote,
            );
      if (check === 'PERIOD')
        return /reporting period|period[_ .-]?(?:end|start)|year ended|الفترة المالية|السنة المنتهية|عن السنة/iu.test(
          span.quote,
        );
      return true;
    })
    .slice(0, 48)
    .map((span, index) => ({ id: `E${index + 1}`, ...span }));
  const rules = check === 'ELIGIBILITY' ? context.references : [];
  const hasManifest = passages.some((p) => p.sourceId === 'case-manifest');
  const hasCurrent = passages.some(
    (p) => p.sourceId !== 'case-manifest' && !p.historical,
  );
  const hasPair = passages.some(
    (a) =>
      a.historical &&
      a.requirementKey &&
      passages.some(
        (b) =>
          !b.historical &&
          b.requirementKey === a.requirementKey &&
          b.sourceId !== a.sourceId,
      ),
  );
  const insufficient =
    !hasCurrent ||
    ((check === 'IDENTITY' || check === 'PERIOD') && !hasManifest) ||
    (check === 'REVISION' && !hasPair) ||
    (check === 'ELIGIBILITY' && !rules.length);
  const leftIds = passages
    .filter((p) =>
      check === 'REVISION'
        ? p.historical
        : check === 'ELIGIBILITY'
          ? p.sourceId !== 'case-manifest' && !p.historical
          : p.sourceId === 'case-manifest',
    )
    .map((p) => p.id);
  const rightIds =
    check === 'ELIGIBILITY'
      ? []
      : passages
          .filter((p) => p.sourceId !== 'case-manifest' && !p.historical)
          .map((p) => p.id);
  return { check, passages, rules, insufficient, leftIds, rightIds };
}

export function focusedSchema(input: ReturnType<typeof focusedInput>) {
  const schema: any = z.toJSONSchema(focusedAnswer);
  schema.properties.leftId.enum = ['NONE', ...input.leftIds];
  schema.properties.rightId.enum = ['NONE', ...input.rightIds];
  if (input.rules.length)
    schema.properties.ruleIds.items.enum = input.rules.map((r) => r.id);
  else schema.properties.ruleIds.maxItems = 0;
  return schema;
}

export function expandFocusedAnswer(
  raw: unknown,
  context: FocusedContext,
  locale: 'en' | 'ar',
  preflight = false,
) {
  const answer = focusedAnswer.parse(raw);
  const input = focusedInput(context);
  if (answer.leftId !== 'NONE' && !input.leftIds.includes(answer.leftId))
    throw new Error('Invalid left comparison passage');
  if (answer.rightId !== 'NONE' && !input.rightIds.includes(answer.rightId))
    throw new Error('Invalid right comparison passage');
  const evidenceIds = [answer.leftId, answer.rightId].filter(
    (id) => id !== 'NONE',
  );
  const selected = evidenceIds.map((id) => {
    const span = input.passages.find((p) => p.id === id);
    if (!span) throw new Error('Unknown evidence passage');
    return span;
  });
  if (new Set(evidenceIds).size !== evidenceIds.length)
    throw new Error('Duplicate evidence passages');
  if (answer.ruleIds.some((id) => !input.rules.some((r) => r.id === id)))
    throw new Error('Unknown guideline reference');
  if (answer.outcome !== 'INSUFFICIENT_EVIDENCE') {
    if (input.insufficient) throw new Error('Insufficient comparable evidence');
    if (input.check === 'IDENTITY' || input.check === 'PERIOD') {
      if (
        !selected.some((p) => p.sourceId === 'case-manifest') ||
        !selected.some((p) => p.sourceId !== 'case-manifest' && !p.historical)
      )
        throw new Error('Comparison must cite both sides');
    } else if (input.check === 'REVISION') {
      if (
        !selected.some(
          (a) =>
            a.historical &&
            a.requirementKey &&
            selected.some(
              (b) => !b.historical && b.requirementKey === a.requirementKey,
            ),
        )
      )
        throw new Error(
          'Revision requires matched current and previous evidence',
        );
    } else if (
      !answer.ruleIds.length ||
      !selected.some((p) => p.sourceId !== 'case-manifest')
    )
      throw new Error('Eligibility requires evidence and an approved clause');
  }
  const arabic = locale === 'ar';
  const titles = {
    IDENTITY: ['Company identity needs comparison', 'يلزم مقارنة هوية الشركة'],
    PERIOD: [
      'Reporting periods need comparison',
      'يلزم مقارنة الفترات المالية',
    ],
    REVISION: ['Evidence revision needs review', 'يلزم مراجعة تعديل الأدلة'],
    ELIGIBILITY: [
      'Eligibility question needs practitioner review',
      'يلزم مراجعة الأهلية من المختص',
    ],
  };
  const title = titles[input.check][arabic ? 1 : 0];
  return validateReviewOutput(
    {
      assessment:
        answer.outcome === 'DIFFERENCE'
          ? 'REVIEW_REQUIRED'
          : answer.outcome === 'NO_DIFFERENCE'
            ? 'NO_ISSUE_FOUND_IN_EXCERPTS'
            : 'INSUFFICIENT_EVIDENCE',
      execution: preflight ? 'PREFLIGHT_ABSTENTION' : 'MODEL',
      findings:
        answer.outcome === 'DIFFERENCE'
          ? [
              {
                category:
                  input.check === 'REVISION'
                    ? 'CORRECTION_REVIEW'
                    : input.check === 'ELIGIBILITY'
                      ? 'ELIGIBILITY_QUESTION'
                      : 'DOCUMENT_MISMATCH',
                severity: 'REVIEW',
                title,
                detail: arabic
                  ? 'اختار النموذج المقاطع أدناه للمقارنة. يجب على المراجع التأكد من وجود اختلاف جوهري؛ هذه ليست نتيجة تدقيق معتمدة.'
                  : 'The model selected the passages below for comparison. The reviewer must confirm whether a material discrepancy exists; this is not an approved audit finding.',
                suggestedQuestion: arabic
                  ? 'يرجى توضيح العلاقة بين المعلومات في المقاطع المرفقة وتقديم الأدلة المصححة عند الحاجة.'
                  : 'Please clarify how the information in the cited passages reconciles and provide corrected supporting evidence if needed.',
                citations: selected.map((p) => ({
                  sourceId: p.sourceId,
                  quote: p.quote,
                })),
                ruleIds: answer.ruleIds,
                requiresHuman: true,
              },
            ]
          : [],
      limitations: [
        arabic
          ? 'فحص محدد لمقتطفات مختارة فقط. عدم العثور على اختلاف لا يعني الموافقة.'
          : 'One focused check on selected excerpts only. No difference found does not mean approval.',
        ...(answer.outcome === 'INSUFFICIENT_EVIDENCE'
          ? [
              arabic
                ? 'الأدلة المقارنة أو المواد المعتمدة غير كافية؛ يلزم فحص بشري.'
                : 'Insufficient comparable evidence or approved clauses; human source inspection is required.',
            ]
          : []),
        'Quoted passages are inserted by the server. Their interpretation still requires independent human review.',
      ],
    },
    context,
  );
}
