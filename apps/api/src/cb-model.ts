import { z } from 'zod';
import { aiReviewOutput, cbModels } from '@qeemah/contracts';
import { cbReviewSkill, type reviewContext } from './cb-review-skill';
import {
  checkInstructions,
  expandFocusedAnswer,
  focusedInput,
  focusedSchema,
  type FocusedContext,
} from './cb-focused-review';

export function groundedOutputSchema(
  context: Pick<ReturnType<typeof reviewContext>, 'sources' | 'references'>,
) {
  const schema: any = z.toJSONSchema(aiReviewOutput);
  const properties = schema.properties.findings.items.properties;
  properties.citations.items.properties.sourceId.enum = context.sources.map(
    (source) => source.id,
  );
  if (context.references.length)
    properties.ruleIds.items.enum = context.references.map(
      (reference) => reference.id,
    );
  else properties.ruleIds.maxItems = 0;
  return schema;
}

export function localModelUrl(value = process.env.CB_AI_URL || '') {
  const url = new URL(value);
  if (
    url.protocol !== 'http:' ||
    !['model-server', '127.0.0.1', 'localhost'].includes(url.hostname) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/'
  )
    throw new Error('Only a configured local model server is permitted');
  return url.origin;
}
export function reviewFailureCode(error: unknown) {
  if (error instanceof z.ZodError) return 'SCHEMA_REJECTED';
  const message = error instanceof Error ? error.message : '';
  if (
    error instanceof Error &&
    ['TimeoutError', 'AbortError'].includes(error.name)
  )
    return 'TIMEOUT';
  if (
    /citation|passage|both sides|Revision requires|Eligibility requires|guideline|comparable evidence/i.test(
      message,
    )
  )
    return 'GROUNDING_REJECTED';
  if (/context exceeds/i.test(message)) return 'CONTEXT_LIMIT';
  if (/Incomplete|tool-bearing|output exceeds|Empty model|JSON/i.test(message))
    return 'MODEL_PROTOCOL';
  if (/inference|model|fetch|registry/i.test(message))
    return 'MODEL_UNAVAILABLE';
  return 'ACCESS_OR_COMPLETION_FAILED';
}
export async function runCbModel(
  model: (typeof cbModels)[number],
  locale: 'en' | 'ar',
  context: FocusedContext,
) {
  if (!(cbModels as readonly string[]).includes(model))
    throw new Error('Unapproved model identifier');
  const endpoint = localModelUrl();
  const input = focusedInput(context);
  if (input.insufficient)
    return {
      result: expandFocusedAnswer(
        {
          outcome: 'INSUFFICIENT_EVIDENCE',
          leftId: 'NONE',
          rightId: 'NONE',
          ruleIds: [],
        },
        context,
        locale,
        true,
      ),
      modelDigest: null,
      durationMs: 0,
    };
  const message = JSON.stringify({
    check: input.check,
    leftEvidence: input.passages.filter((p) => input.leftIds.includes(p.id)),
    rightEvidence: input.passages.filter((p) => input.rightIds.includes(p.id)),
    approvedRules: input.rules,
  });
  if (Buffer.byteLength(message, 'utf8') > 12000)
    throw new Error('Review context exceeds the local token-safety budget');
  const tags = await fetch(endpoint + '/api/tags', {
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  });
  if (!tags.ok) throw new Error('Local model registry unavailable');
  const installed = (await tags.json()).models?.find(
    (m: any) => m.name === model,
  );
  if (!installed?.digest)
    throw new Error('Requested local model is not installed');
  const started = performance.now();
  const response = await fetch(endpoint + '/api/chat', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(240000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      stream: false,
      ...(model.startsWith('qwen') ? { think: false } : {}),
      format: focusedSchema(input),
      keep_alive: '2m',
      options: {
        temperature: 0,
        seed: 17,
        num_ctx: 8192,
        num_predict: 180,
        num_thread: 4,
      },
      messages: [
        {
          role: 'system',
          content: cbReviewSkill.instructions.replace(
            '{{CHECK}}',
            checkInstructions[input.check],
          ),
        },
        { role: 'user', content: message },
      ],
    }),
  });
  if (!response.ok) throw new Error('Local inference failed');
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Empty model response');
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 128000) {
      await reader.cancel();
      throw new Error('Model output exceeds limit');
    }
    chunks.push(value);
  }
  const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (
    !payload.done ||
    payload.done_reason === 'length' ||
    payload.message?.tool_calls?.length
  )
    throw new Error('Incomplete or tool-bearing model output rejected');
  return {
    result: expandFocusedAnswer(
      JSON.parse(payload.message.content),
      context,
      locale,
    ),
    modelDigest: installed.digest,
    durationMs: Math.round(performance.now() - started),
  };
}
