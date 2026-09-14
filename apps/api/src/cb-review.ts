import {
  Controller,
  Get,
  Post,
  Req,
  Param,
  Body,
  UseGuards,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import {
  aiReviewRequest,
  aiReviewDecision,
  cbModels,
  type Actor,
  type CbCheck,
} from '@qeemah/contracts';
import { AuthGuard, requireRole, type AuthRequest } from './auth';
import { access, assertActiveCB } from './access';
import { validateCase } from './assurance';
import { audit, db, json, transaction, type Tx } from './database';
import {
  reviewContext,
  cbReviewSkill,
  type ReviewClause,
} from './cb-review-skill';
import { runCbModel, reviewFailureCode } from './cb-model';
import { focusedInput } from './cb-focused-review';

async function contextFor(
  actor: Actor,
  id: string,
  tx: Tx = db,
  check: CbCheck = 'IDENTITY',
) {
  const c = await access(actor, id, tx);
  assertActiveCB(actor, c);
  const resources = await tx.regulatoryResource.findMany({
    where: {
      kind: 'GUIDELINE',
      status: 'ACTIVE',
      effectiveFrom: { lte: c.periodEnd },
    },
    orderBy: { effectiveFrom: 'desc' },
    take: 4,
  });
  const clauses: ReviewClause[] = [];
  const schema = z
    .array(
      z
        .object({
          id: z.string().min(1).max(50),
          text: z.string().min(10).max(4000),
          locator: z.string().min(1).max(150),
        })
        .strict(),
    )
    .max(100);
  for (const resource of resources) {
    const parsed = schema.safeParse((resource.metadata as any).reviewClauses);
    if (parsed.success)
      for (const clause of parsed.data)
        clauses.push({
          id: `${resource.id}:${clause.id}`,
          text: clause.text,
          source: `${resource.url} — ${clause.locator}`,
          checksum: resource.checksum,
        });
  }
  return { c, context: reviewContext(c, clauses, check) };
}
const leaseExpired = (createdAt: Date) =>
  Date.now() - createdAt.getTime() > 300000;

@Controller('api/v1')
@UseGuards(AuthGuard)
export class CbReviewController {
  @Get('icv-cases/:id/ai-reviews') async list(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Query('cursor') cursor?: string,
  ) {
    requireRole(req.actor, ['CB_ADMIN', 'CB_REVIEWER']);
    const { c, context } = await contextFor(req.actor, id);
    const rows = await db.aiReview.findMany({
      where: {
        caseId: id,
        tenantId: c.tenantId,
        cbTenantId: req.actor.tenantId,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 10,
      ...(cursor ? { cursor: { id: z.uuid().parse(cursor) }, skip: 1 } : {}),
    });
    return {
      enabled: process.env.CB_AI_ENABLED === 'true',
      models: cbModels,
      qualification: 'NOT_CB_VALIDATED',
      nextCursor: rows.length === 10 ? rows.at(-1)!.id : null,
      runs: rows.map((run) => ({
        ...run,
        stale: run.inputHash !== context.inputHash,
        interrupted: run.status === 'RUNNING' && leaseExpired(run.createdAt),
      })),
    };
  }
  @Post('icv-cases/:id/ai-reviews') async start(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    requireRole(req.actor, ['CB_ADMIN', 'CB_REVIEWER']);
    const data = aiReviewRequest.parse(body);
    const prior = await access(req.actor, id);
    assertActiveCB(req.actor, prior);
    if (process.env.CB_AI_ENABLED !== 'true')
      throw new ServiceUnavailableException('Local AI review is not enabled');
    const actor = { ...req.actor, tenantId: prior.tenantId };
    const run = await transaction(actor, async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(609103)`;
      const { c, context } = await contextFor(req.actor, id, tx, data.check);
      if (
        await tx.aiReview.count({
          where: {
            status: 'RUNNING',
            createdAt: { gt: new Date(Date.now() - 300000) },
          },
        })
      )
        throw new ConflictException(
          'Local reviewer is busy; retry after the current run completes',
        );
      if (
        (await tx.aiReview.count({
          where: {
            createdBy: req.actor.id,
            createdAt: { gt: new Date(Date.now() - 3600000) },
          },
        })) >= 20
      )
        throw new ConflictException('Hourly AI review limit reached');
      const systemFindings = await validateCase(c, tx);
      const selection = focusedInput(context);
      const created = await tx.aiReview.create({
        data: {
          tenantId: c.tenantId,
          caseId: id,
          cbTenantId: req.actor.tenantId,
          createdBy: req.actor.id,
          model: data.model,
          caseVersion: c.version,
          inputHash: context.inputHash,
          skillVersion: cbReviewSkill.version,
          context: json({
            ...context,
            locale: data.locale,
            systemFindings,
            selection: {
              insufficient: selection.insufficient,
              sources: context.sources.map((s) => ({
                sourceId: s.id,
                label: s.label,
                selectedCharacters: selection.passages
                  .filter((p) => p.sourceId === s.id)
                  .reduce((sum, p) => sum + p.quote.length, 0),
                warning: s.extractionWarning || null,
              })),
            },
          }),
        },
      });
      await audit(
        tx,
        actor,
        'ai_review.started',
        created.id,
        {
          model: data.model,
          check: data.check,
          inputHash: context.inputHash,
          skillVersion: cbReviewSkill.version,
        },
        id,
      );
      return created;
    });
    // Inference is outside the database transaction. Crash/timeout leases are
    // visible as interrupted; no fabricated fallback or automatic approvals.
    void this.complete(req.actor, run.id).catch(() =>
      console.error('cb_review_completion_failed'),
    );
    return { id: run.id, status: run.status };
  }
  private async complete(actor: Actor, id: string) {
    const run = await db.aiReview.findUniqueOrThrow({ where: { id } });
    try {
      const stored = run.context as any;
      const output = await runCbModel(
        run.model as (typeof cbModels)[number],
        stored.locale,
        {
          sources: stored.sources,
          references: stored.references,
          limitations: stored.limitations,
          check: stored.check || 'IDENTITY',
        },
      );
      await transaction({ ...actor, tenantId: run.tenantId }, async (tx) => {
        const { context } = await contextFor(actor, run.caseId, tx);
        if (leaseExpired(run.createdAt))
          throw new Error('Inference lease expired');
        await tx.aiReview.update({
          where: { id },
          data: {
            status: 'COMPLETED',
            result: json(output.result),
            modelDigest: output.modelDigest,
            durationMs: output.durationMs,
            completedAt: new Date(),
          },
        });
        await audit(
          tx,
          { ...actor, tenantId: run.tenantId },
          'ai_review.completed',
          id,
          {
            stale: context.inputHash !== run.inputHash,
            modelDigest: output.modelDigest,
            findings: output.result.findings.length,
          },
          run.caseId,
        );
      });
    } catch (error) {
      const failureCode = reviewFailureCode(error);
      await transaction({ ...actor, tenantId: run.tenantId }, async (tx) => {
        const changed = await tx.aiReview.updateMany({
          where: { id, status: 'RUNNING' },
          data: {
            status: 'FAILED',
            completedAt: new Date(),
            error: `Local review failed (${failureCode}). No approval was made; retry or inspect the evidence manually.`,
          },
        });
        if (changed.count)
          await audit(
            tx,
            { ...actor, tenantId: run.tenantId },
            'ai_review.failed',
            id,
            { failureCode },
            run.caseId,
          );
      });
    }
  }
  @Post('ai-reviews/:id/decisions') async decide(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    requireRole(req.actor, ['CB_ADMIN', 'CB_REVIEWER']);
    const data = aiReviewDecision.parse(body);
    const prior = await db.aiReview.findFirst({
      where: { id: z.uuid().parse(id), cbTenantId: req.actor.tenantId },
    });
    if (!prior) throw new NotFoundException();
    return transaction(
      { ...req.actor, tenantId: prior.tenantId },
      async (tx) => {
        const { context, c } = await contextFor(req.actor, prior.caseId, tx);
        const run = await tx.aiReview.findUniqueOrThrow({ where: { id } });
        if (run.status !== 'COMPLETED' || run.inputHash !== context.inputHash)
          throw new ConflictException(
            'Review is incomplete or stale; rerun after evidence changes',
          );
        const finding = (run.result as any)?.findings[data.index];
        if (!finding) throw new NotFoundException();
        const decisions = run.decisions as any;
        if (decisions[data.index])
          throw new ConflictException('Finding already dispositioned');
        let queryId: string | null = null;
        if (data.decision === 'PUBLISH_QUERY') {
          const query = await tx.reviewQuery.create({
            data: {
              tenantId: c.tenantId,
              caseId: c.id,
              authorId: req.actor.id,
              body: data.note,
              anchor: `AI draft ${run.id}, finding ${data.index + 1}; human reviewed`,
            },
          });
          queryId = query.id;
          await audit(
            tx,
            { ...req.actor, tenantId: c.tenantId },
            'review.query.created',
            query.id,
            { aiReviewId: id, reviewedBy: req.actor.id },
            c.id,
          );
        }
        const decision = {
          ...data,
          reviewedBy: req.actor.id,
          reviewedAt: new Date().toISOString(),
          queryId,
        };
        await tx.aiReview.update({
          where: { id },
          data: { decisions: json({ ...decisions, [data.index]: decision }) },
        });
        await audit(
          tx,
          { ...req.actor, tenantId: c.tenantId },
          'ai_review.dispositioned',
          id,
          decision,
          c.id,
        );
        return decision;
      },
    );
  }
}
