import {
  Controller,
  Get,
  Post,
  Body,
  Query,
  Param,
  Req,
  Res,
  UseGuards,
  NotFoundException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import type { Response } from 'express';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import {
  pageQuery,
  cbOnboardingInput,
  supportRequestInput,
  supportDecisionInput,
  auditQuery,
} from '@qeemah/contracts';
import { AuthGuard, requireRole, digest, type AuthRequest } from './auth';
import { db, transaction, audit } from './database';
import { caseInclude, publicCase, cleanDocument, writable } from './access';
import { getObject } from './storage';
import { productionChecks } from './production';
const page = <T extends { id: string }>(rows: T[], limit: number) => ({
  items: rows.slice(0, limit),
  nextCursor: rows.length > limit ? rows[limit - 1].id : null,
});
const paging = (q: { cursor?: string; limit: number }) => ({
  take: q.limit + 1,
  ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
});
function admin(req: AuthRequest) {
  requireRole(req.actor, ['PLATFORM_ADMIN']);
  if (req.actor.kind !== 'PLATFORM') throw new ForbiddenException();
}
@Controller('api/v1')
@UseGuards(AuthGuard)
export class AdministrationController {
  @Get('admin/overview') async overview(@Req() req: AuthRequest) {
    admin(req);
    const [organisations, memberships, resources, support, checkpoint] =
      await Promise.all([
        db.tenant.groupBy({ by: ['kind'], _count: { id: true } }),
        db.membership.count({ where: { active: true } }),
        db.regulatoryResource.groupBy({
          by: ['kind', 'status'],
          _count: { id: true },
        }),
        db.supportGrant.count({
          where: { status: 'PENDING', expiresAt: { gt: new Date() } },
        }),
        db.auditEvent.findFirst({
          orderBy: { sequence: 'desc' },
          select: { hash: true, sequence: true, createdAt: true },
        }),
      ]);
    return {
      organisations,
      memberships,
      resources,
      pendingSupport: support,
      checkpoint: checkpoint
        ? { ...checkpoint, sequence: String(checkpoint.sequence) }
        : null,
      configuration: productionChecks(),
      releaseGates: [
        {
          id: 'workbook',
          pass: resources.some(
            (r) => r.kind === 'WORKBOOK' && r.status === 'ACTIVE',
          ),
          description: 'Reviewed official workbook registered and active',
        },
        {
          id: 'formula',
          pass: resources.some(
            (r) => r.kind === 'FORMULA' && r.status === 'ACTIVE',
          ),
          description:
            'Practitioner-reviewed formula, mappings and parity fixtures activated',
        },
        {
          id: 'directory',
          pass: resources.some(
            (r) => r.kind === 'DIRECTORY' && r.status === 'ACTIVE',
          ),
          description:
            'Reviewed certifying-body directory activated; onboarding also checks freshness',
        },
        {
          id: 'external-integration',
          pass: false,
          description:
            'No official MoIAT API credentials or integration agreement supplied. Use documented manual external handover; never report a simulated submission as official.',
        },
      ],
      production: process.env.DEPLOYMENT_ENV === 'production',
    };
  }
  @Get('admin/organisations') async organisations(
    @Req() req: AuthRequest,
    @Query() query: unknown,
  ) {
    admin(req);
    const q = pageQuery.parse(query);
    return page(
      await db.tenant.findMany({
        ...paging(q),
        orderBy: { id: 'asc' },
        include: { _count: { select: { memberships: true, cases: true } } },
      }),
      q.limit,
    );
  }
  @Post('admin/organisations') async onboard(
    @Req() req: AuthRequest,
    @Body() body: unknown,
  ) {
    admin(req);
    const data = cbOnboardingInput.parse(body);
    const token = randomBytes(32).toString('hex');
    return transaction(req.actor, async (tx) => {
      // Serialize directory activation and onboarding so a superseded snapshot cannot be linked mid-command.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(654829)`;
      const directory = await tx.regulatoryResource.findFirst({
        where: {
          id: data.directoryResourceId,
          kind: 'DIRECTORY',
          status: 'ACTIVE',
        },
      });
      if (
        !directory ||
        Date.now() - directory.retrievedAt.getTime() > 30 * 86400000 ||
        directory.effectiveFrom > new Date().toISOString().slice(0, 10)
      )
        throw new ConflictException(
          'A current active reviewed directory is required',
        );
      const bodies = (directory.metadata as any).bodies || [];
      if (
        !bodies.some(
          (b: any) =>
            b.name === data.directoryBodyName && b.status === 'AUTHORISED',
        )
      )
        throw new ConflictException(
          'Select an authorised body from the reviewed directory',
        );
      if (
        await tx.tenant.findFirst({
          where: { kind: 'CB', directoryBodyName: data.directoryBodyName },
        })
      )
        throw new ConflictException(
          'This certifying body already has a workspace',
        );
      const tenant = await tx.tenant.create({
        data: {
          name: data.name,
          kind: 'CB',
          directoryResourceId: directory.id,
          directoryBodyName: data.directoryBodyName,
          verificationReference: data.verificationReference,
        },
      });
      const invitation = await tx.invitation.create({
        data: {
          tenantId: tenant.id,
          email: data.email.toLowerCase(),
          role: 'CB_ADMIN',
          createdBy: req.actor.id,
          tokenHash: digest(token),
          expiresAt: new Date(Date.now() + 7 * 86400000),
        },
      });
      await audit(tx, req.actor, 'organisation.onboarded', tenant.id, {
        directoryId: directory.id,
        body: data.directoryBodyName,
        verificationReference: data.verificationReference,
      });
      return {
        tenant,
        invitationId: invitation.id,
        acceptUrl:
          process.env.WEB_ORIGIN + '/api/v1/auth/login?invitation=' + token,
      };
    });
  }
  @Get('admin/audit-events') async events(
    @Req() req: AuthRequest,
    @Query() query: unknown,
  ) {
    admin(req);
    const q = auditQuery.parse(query);
    const rows = await db.auditEvent.findMany({
      ...paging(q),
      where: {
        ...(q.action
          ? { action: { contains: q.action, mode: 'insensitive' } }
          : {}),
        ...(q.tenantId ? { tenantId: q.tenantId } : {}),
        ...(q.actorId ? { actorId: q.actorId } : {}),
        ...(q.from || q.to
          ? {
              createdAt: {
                ...(q.from ? { gte: new Date(q.from) } : {}),
                ...(q.to ? { lte: new Date(q.to) } : {}),
              },
            }
          : {}),
      },
      orderBy: { sequence: 'desc' },
      select: {
        id: true,
        sequence: true,
        tenantId: true,
        caseId: true,
        actorId: true,
        action: true,
        targetId: true,
        hash: true,
        previousHash: true,
        requestId: true,
        createdAt: true,
      },
    });
    // Deliberately omit business payloads from platform audit search.
    return page(
      rows.map((r) => ({ ...r, sequence: String(r.sequence) })),
      q.limit,
    );
  }
  @Get('admin/job-runs') async jobs(
    @Req() req: AuthRequest,
    @Query() query: unknown,
  ) {
    admin(req);
    const q = pageQuery
      .extend({
        status: z
          .enum(['FAILED', 'QUEUED', 'RUNNING', 'COMPLETED', 'CANCELLED'])
          .optional(),
      })
      .parse(query);
    const rows = await db.jobRun.findMany({
      ...paging(q),
      where: q.status ? { status: q.status } : {},
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        documentId: true,
        status: true,
        attempts: true,
        leaseUntil: true,
        updatedAt: true,
        createdAt: true,
      },
    });
    return page(rows, q.limit);
  }
  @Post('admin/jobs/:id/retry') async retry(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    admin(req);
    z.uuid().parse(id);
    const { reason } = z
      .object({ reason: z.string().trim().min(10).max(1000) })
      .parse(body);
    const job = await db.jobRun.findUnique({
      where: { id },
      include: { document: { include: { icvCase: true } } },
    });
    if (!job) throw new NotFoundException();
    return transaction(
      { ...req.actor, tenantId: job.document.tenantId },
      async (tx) => {
        const current = await tx.jobRun.findUniqueOrThrow({
          where: { id },
          include: { document: { include: { icvCase: true } } },
        });
        writable(current.document.icvCase);
        if (
          current.document.deletedAt ||
          current.document.status === 'QUARANTINED' ||
          current.status !== 'FAILED'
        )
          throw new ConflictException(
            'Only failed processing on an unlocked, retained document can be retried',
          );
        const changed = await tx.jobRun.updateMany({
          where: { id, status: 'FAILED' },
          data: { status: 'QUEUED', error: null, leaseUntil: null },
        });
        if (!changed.count) throw new ConflictException('Job changed; refresh');
        await tx.document.update({
          where: { id: current.documentId },
          data: { status: 'PROCESSING' },
        });
        await audit(
          tx,
          req.actor,
          'admin.job_retried',
          id,
          { reason },
          current.document.caseId,
        );
        return { ok: true };
      },
    );
  }
  @Get('admin/support') async support(
    @Req() req: AuthRequest,
    @Query() query: unknown,
  ) {
    admin(req);
    const q = pageQuery.parse(query);
    return page(
      await db.supportGrant.findMany({
        ...paging(q),
        where: { requestedBy: req.actor.id },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
      q.limit,
    );
  }
  @Post('admin/support') async requestSupport(
    @Req() req: AuthRequest,
    @Body() body: unknown,
  ) {
    admin(req);
    const data = supportRequestInput.parse(body);
    // A case ID must be supplied by the requesting company; there is no cross-tenant case browser.
    const c = await db.icvCase.findFirst({
      where: { id: data.caseId, deletedAt: null },
    });
    if (!c) throw new NotFoundException('Case not found');
    return transaction({ ...req.actor, tenantId: c.tenantId }, async (tx) => {
      const grant = await tx.supportGrant.create({
        data: {
          tenantId: c.tenantId,
          caseId: c.id,
          requestedBy: req.actor.id,
          reason: data.reason,
          expiresAt: new Date(Date.now() + data.hours * 3600000),
        },
      });
      await audit(
        tx,
        { ...req.actor, tenantId: c.tenantId },
        'support.requested',
        grant.id,
        { reason: data.reason, expiresAt: grant.expiresAt },
        c.id,
      );
      return grant;
    });
  }
  @Get('support-grants') async companyGrants(
    @Req() req: AuthRequest,
    @Query() query: unknown,
  ) {
    requireRole(req.actor, ['OWNER']);
    const q = pageQuery.parse(query);
    return page(
      await db.supportGrant.findMany({
        ...paging(q),
        where: { tenantId: req.actor.tenantId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
      q.limit,
    );
  }
  @Post('support-grants/:id/decision') async decide(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    requireRole(req.actor, ['OWNER']);
    z.uuid().parse(id);
    const data = supportDecisionInput.parse(body);
    return transaction(req.actor, async (tx) => {
      const grant = await tx.supportGrant.findFirst({
        where: { id, tenantId: req.actor.tenantId },
      });
      if (!grant) throw new NotFoundException();
      const approver = await tx.membership.findUniqueOrThrow({
        where: { id: req.actor.id },
      });
      const requester = await tx.membership.findUniqueOrThrow({
        where: { id: grant.requestedBy },
      });
      if (approver.subject === requester.subject)
        throw new ForbiddenException(
          'Support access requires an independent company owner',
        );
      if (
        grant.expiresAt <= new Date() ||
        !(
          data.decision === 'REVOKE' ? ['PENDING', 'ACTIVE'] : ['PENDING']
        ).includes(grant.status)
      )
        throw new ConflictException('Support request is no longer actionable');
      const updated = await tx.supportGrant.update({
        where: { id },
        data: {
          status:
            data.decision === 'APPROVE'
              ? 'ACTIVE'
              : data.decision === 'DECLINE'
                ? 'DECLINED'
                : 'REVOKED',
          ...(data.decision === 'APPROVE'
            ? { approvedBy: req.actor.id, approvedAt: new Date() }
            : { revokedAt: new Date() }),
        },
      });
      await audit(
        tx,
        req.actor,
        'support.' + data.decision.toLowerCase(),
        id,
        { requestedBy: grant.requestedBy },
        grant.caseId,
      );
      return updated;
    });
  }
  private async supportCase(req: AuthRequest, id: string) {
    admin(req);
    z.uuid().parse(id);
    return transaction(req.actor, async (tx) => {
      const grant = await tx.supportGrant.findFirst({
        where: {
          id,
          requestedBy: req.actor.id,
          status: 'ACTIVE',
          expiresAt: { gt: new Date() },
        },
      });
      if (!grant)
        throw new NotFoundException(
          'Active owner-approved support access is required',
        );
      const c = await tx.icvCase.findFirst({
        where: { id: grant.caseId, tenantId: grant.tenantId, deletedAt: null },
        include: caseInclude,
      });
      if (!c) throw new NotFoundException();
      await audit(
        tx,
        { ...req.actor, tenantId: grant.tenantId },
        'support.case_viewed',
        grant.id,
        {},
        c.id,
      );
      return c;
    });
  }
  @Get('admin/support/:id/case') async viewSupport(
    @Req() req: AuthRequest,
    @Param('id') id: string,
  ) {
    return publicCase(await this.supportCase(req, id));
  }
  @Get('admin/support/:id/documents/:documentId') async supportDocument(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Param('documentId') documentId: string,
    @Res() res: Response,
  ) {
    const c = await this.supportCase(req, id);
    const d = c.documents.find((d) => d.id === documentId && cleanDocument(d));
    if (!d) throw new NotFoundException();
    const bytes = await getObject(d.objectKey);
    // Recheck after object retrieval: expiry/revocation must apply at delivery time too.
    await this.supportCase(req, id);
    await transaction(req.actor, (tx) =>
      audit(
        tx,
        { ...req.actor, tenantId: c.tenantId },
        'support.document_downloaded',
        d.id,
        { grantId: id },
        c.id,
      ),
    );
    res.setHeader('Content-Type', d.mime);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(d.name)}`,
    );
    res.setHeader('Cache-Control', 'no-store');
    res.send(bytes);
  }
}
