import 'reflect-metadata';
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import {
  Module,
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Query,
  Body,
  Req,
  Res,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
  NotFoundException,
  ConflictException,
  ForbiddenException,
  Catch,
  ArgumentsHost,
  HttpException,
  ExceptionFilter,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { randomUUID } from 'node:crypto';
import archiver from 'archiver';
import { z } from 'zod';
import {
  entitySchema,
  caseSchema,
  fieldSchema,
  reviewSchema,
  consentSchema,
  scenarioSchema,
  certificateSchema,
  ruleSet,
  states,
} from '@qeemah/contracts';
import { checklist, assertTransition, hash } from '@qeemah/rules';
import { db, transaction, audit, json } from './database';
import {
  AuthGuard,
  type AuthRequest,
  createSession,
  mutationOrigin,
  requireRole,
  digest,
} from './auth';
import { initStorage, putObject, getObject, inspect, sha256 } from './storage';
import { recoverJobs } from './jobs';
import { IdentityController, TeamController } from './identity';
import { DocumentToolsController } from './document-tools';
import { LifecycleController } from './lifecycle';
import { DemoController, assertDemoCB } from './demo';
import { ResourceController } from './resources';
import { NotificationController, processLifecycle } from './notifications';
import { OperationsController } from './operations';
import { IdempotencyInterceptor } from './idempotency';
import { startQueue } from './queue';
import { validateCase } from './assurance';
const writer = ['OWNER', 'PREPARER'] as const;
import {
  caseInclude,
  access,
  own,
  writable,
  cleanDocument,
  publicCase,
  assertActiveCB,
} from './access';
import { AdministrationController } from './administration';
import { CbReviewController } from './cb-review';
import { assertProductionConfiguration } from './production';
@Catch()
class Problems implements ExceptionFilter {
  catch(error: any, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const status =
      error instanceof HttpException
        ? error.getStatus()
        : error instanceof z.ZodError
          ? 400
          : error?.code === 'P2002'
            ? 409
            : 500;
    const detail =
      error instanceof z.ZodError
        ? error.issues
            .map((i) => i.path.join('.') + ': ' + i.message)
            .join('; ')
        : error?.code === 'P2002'
          ? 'This record already exists'
          : status < 500
            ? error.message
            : 'The request could not be completed';
    if (status === 500)
      console.error('request_failed', error?.name, error?.code);
    res
      .status(status)
      .type('application/problem+json')
      .json({
        type: 'about:blank',
        title: status === 500 ? 'Internal error' : 'Request rejected',
        status,
        detail,
        requestId: randomUUID(),
      });
  }
}
@Controller('api/v1')
class PublicController {
  @Get('health') async health() {
    await db.$queryRaw`SELECT 1`;
    return { status: 'ok', service: 'qeemah-api' };
  }
  @Get('auth/demo-personas') async personas() {
    if (process.env.DEMO_MODE !== 'true')
      return { enabled: false, personas: [] };
    return {
      enabled: true,
      personas: await db.membership.findMany({
        where: { active: true, subject: { startsWith: 'demo:' } },
        select: {
          id: true,
          name: true,
          role: true,
          tenant: { select: { name: true, kind: true } },
        },
        orderBy: { name: 'asc' },
      }),
    };
  }
  @Post('auth/demo-session') async login(
    @Req() req: Request,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    mutationOrigin(req);
    if (process.env.DEMO_MODE !== 'true') throw new ForbiddenException();
    const { membershipId } = z.object({ membershipId: z.uuid() }).parse(body);
    const member = await db.membership.findUnique({
      where: {
        id: membershipId,
        active: true,
        subject: { startsWith: 'demo:' },
      },
    });
    if (!member) throw new NotFoundException();
    const token = await createSession(member.id);
    res.cookie('qf_session', token, {
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.COOKIE_SECURE === 'true',
      maxAge: 8 * 3600000,
      path: '/',
    });
    return { ok: true };
  }
}
@Controller('api/v1')
@UseGuards(AuthGuard)
class ApiController {
  @Get('auth/me') me(@Req() req: AuthRequest) {
    return { ...req.actor, demo: process.env.DEMO_MODE === 'true' };
  }
  @Post('auth/logout') async logout(
    @Req() req: AuthRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (req.cookies.qf_session)
      await db.session.deleteMany({
        where: { hash: digest(req.cookies.qf_session) },
      });
    res.clearCookie('qf_session', { path: '/' });
    return { ok: true };
  }
  @Get('entities') entities(@Req() req: AuthRequest) {
    return db.legalEntity.findMany({
      where: { tenantId: req.actor.tenantId },
      orderBy: { createdAt: 'desc' },
    });
  }
  @Post('entities') async entity(
    @Req() req: AuthRequest,
    @Body() body: unknown,
  ) {
    requireRole(req.actor, ['OWNER', 'PREPARER']);
    const data = entitySchema.parse(body);
    return transaction(req.actor, async (tx) => {
      const e = await tx.legalEntity.create({
        data: { ...data, tenantId: req.actor.tenantId },
      });
      await audit(tx, req.actor, 'entity.created', e.id);
      return e;
    });
  }
  @Get('icv-cases') async cases(@Req() req: AuthRequest) {
    const actor = req.actor;
    const cases = await db.icvCase.findMany({
      where: {
        deletedAt: null,
        OR: [
          { tenantId: actor.tenantId },
          {
            engagements: {
              some: {
                cbTenantId: actor.tenantId,
                ...(actor.role === 'CB_REVIEWER'
                  ? { OR: [{ reviewerId: null }, { reviewerId: actor.id }] }
                  : {}),
                status: { in: ['INVITED', 'ACTIVE'] },
                expiresAt: { gt: new Date() },
              },
            },
          },
        ],
      },
      include: caseInclude,
      orderBy: { updatedAt: 'desc' },
    });
    return cases.map(publicCase);
  }
  @Post('icv-cases') async createCase(
    @Req() req: AuthRequest,
    @Body() body: unknown,
  ) {
    requireRole(req.actor, [...writer]);
    const data = caseSchema.parse(body);
    return transaction(req.actor, async (tx) => {
      const entity = await tx.legalEntity.findFirst({
        where: { id: data.entityId, tenantId: req.actor.tenantId },
      });
      if (!entity) throw new NotFoundException('Entity not found');
      const c = await tx.icvCase.create({
        data: {
          tenantId: req.actor.tenantId,
          entityId: entity.id,
          periodStart: data.periodStart,
          periodEnd: data.periodEnd,
          profile: json({
            hasExports: data.hasExports,
            hasSuppliers: data.hasSuppliers,
            hasEmployees: data.hasEmployees,
          }),
        },
      });
      await audit(tx, req.actor, 'case.created', c.id, {}, c.id);
      return c;
    });
  }
  @Get('icv-cases/:id') async detail(
    @Req() req: AuthRequest,
    @Param('id') id: string,
  ) {
    return publicCase(await access(req.actor, id));
  }
  @Post('icv-cases/:id/documents')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 20 * 1024 * 1024, files: 1, fields: 2 },
    }),
  )
  async upload(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Body() body: any,
  ) {
    const c = await access(req.actor, id);
    const sample = body.requirementKey === 'sample_certificate';
    const certificateFile = [
      'official_certificate',
      'certificate_verification',
    ].includes(body.requirementKey);
    if (sample) assertDemoCB(req, c);
    else if (certificateFile && req.actor.tenantId !== c.tenantId)
      assertActiveCB(req.actor, c);
    else {
      requireRole(req.actor, [...writer, 'SIGNATORY']);
      own(req.actor, c);
    }
    if (!certificateFile && !sample) writable(c);
    if (c.status === 'WITHDRAWN')
      throw new ConflictException(
        'Withdrawn cases cannot receive certificate evidence',
      );
    if (!file?.size) throw new BadRequestException('Choose a non-empty file');
    const requirementKey = z.string().max(100).parse(body.requirementKey);
    if (
      ![
        'official_certificate',
        'certificate_verification',
        'eligibility_review',
        ...(sample ? ['sample_certificate'] : []),
        ...checklist(c.entity.companyType, c.profile as any).map((r) => r.key),
      ].includes(requirementKey)
    )
      throw new BadRequestException('Unknown requirement');
    let mime;
    try {
      mime = inspect(file.originalname, file.buffer);
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
    const name = file.originalname
      .replace(/[\x00-\x1f/\\]/g, '_')
      .slice(0, 180);
    const digest = sha256(file.buffer);
    const objectKey = `${c.tenantId}/${id}/${randomUUID()}`;
    return transaction({ ...req.actor, tenantId: c.tenantId }, async (tx) => {
      const current = await access(req.actor, id, tx);
      if (sample) assertDemoCB(req, current);
      else if (certificateFile && req.actor.tenantId !== current.tenantId)
        assertActiveCB(req.actor, current);
      if (current.status === 'WITHDRAWN')
        throw new ConflictException('Case is withdrawn');
      if (!certificateFile && !sample) writable(current);
      if (
        current.documents.length >= 100 ||
        current.documents.reduce((n, d) => n + d.bytes, 0) + file.size >
          1024 ** 3
      )
        throw new BadRequestException('Case storage limit reached');
      if (
        current.documents.some(
          (d) => d.sha256 === digest && d.requirementKey === requirementKey,
        )
      )
        throw new ConflictException('This exact evidence is already uploaded');
      const version =
        Math.max(
          0,
          ...current.documents
            .filter((d) => d.requirementKey === requirementKey)
            .map((d) => d.version),
        ) + 1;
      await putObject(objectKey, file.buffer);
      const d = await tx.document.create({
        data: {
          tenantId: c.tenantId,
          caseId: id,
          requirementKey,
          name,
          mime,
          bytes: file.size,
          sha256: digest,
          objectKey,
          version,
          status: 'PROCESSING',
          uploadedBy: req.actor.id,
          job: { create: {} },
        },
      });
      await tx.icvCase.update({
        where: { id },
        data: {
          version: { increment: 1 },
          validationVersion: null,
          ...(current.status === 'DRAFT' ? { status: 'COLLECTING' } : {}),
        },
      });
      await audit(
        tx,
        { ...req.actor, tenantId: c.tenantId },
        'document.uploaded',
        d.id,
        { sha256: digest, version },
        id,
      );
      const { objectKey: _key, ...safe } = d;
      return safe;
    });
  }
  @Get('documents/:id/download') async download(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const d = await db.document.findUnique({ where: { id } });
    if (!d) throw new NotFoundException();
    const c = await access(req.actor, d.caseId);
    if (!cleanDocument(d))
      throw new ConflictException('File must pass scanning before download');
    const bytes = await getObject(d.objectKey);
    await transaction({ ...req.actor, tenantId: c.tenantId }, (tx) =>
      audit(
        tx,
        { ...req.actor, tenantId: c.tenantId },
        'document.downloaded',
        id,
        {},
        c.id,
      ),
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(d.name)}`,
    );
    res.type(d.mime).send(bytes);
  }
  @Post('documents/:id/retry') async retry(
    @Req() req: AuthRequest,
    @Param('id') id: string,
  ) {
    requireRole(req.actor, [...writer]);
    const d = await db.document.findUnique({ where: { id } });
    if (!d) throw new NotFoundException();
    return transaction(req.actor, async (tx) => {
      const c = await access(req.actor, d.caseId, tx);
      own(req.actor, c);
      writable(c);
      const job = await tx.jobRun.findUnique({ where: { documentId: id } });
      if (!job || job.status !== 'FAILED' || d.status === 'QUARANTINED')
        throw new ConflictException('Only failed processing can be retried');
      await tx.jobRun.update({
        where: { id: job.id },
        data: { status: 'QUEUED', attempts: 0, error: null },
      });
      await tx.document.update({
        where: { id },
        data: { status: 'PROCESSING' },
      });
      await audit(tx, req.actor, 'extraction.retried', id, {}, c.id);
      return { ok: true };
    });
  }
  @Post('icv-cases/:id/fields') async addField(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    requireRole(req.actor, [...writer]);
    const data = fieldSchema.parse(body);
    return transaction(req.actor, async (tx) => {
      const c = await access(req.actor, id, tx);
      own(req.actor, c);
      writable(c);
      const d = c.documents.find((d) => d.id === data.documentId);
      if (!d || !cleanDocument(d))
        throw new BadRequestException('Select scanned evidence in this case');
      const f = await tx.extractedField.create({
        data: {
          ...data,
          caseId: id,
          tenantId: c.tenantId,
          confidence: 0,
          method: 'human-entry/v1',
        },
      });
      await tx.icvCase.update({
        where: { id },
        data: { version: { increment: 1 }, validationVersion: null },
      });
      await audit(
        tx,
        req.actor,
        'field.proposed',
        f.id,
        { value: data.value, source: data.source },
        id,
      );
      return f;
    });
  }
  @Patch('fields/:id') async reviewField(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    requireRole(req.actor, ['OWNER', 'REVIEWER']);
    const data = reviewSchema.parse(body);
    const f = await db.extractedField.findUnique({ where: { id } });
    if (!f) throw new NotFoundException();
    return transaction(req.actor, async (tx) => {
      const c = await access(req.actor, f.caseId, tx);
      own(req.actor, c);
      writable(c);
      const current = c.fields.find((v) => v.id === id)!;
      if (current.method.startsWith('approved-import/'))
        throw new ConflictException(
          'Correct and re-import the source schedule; derived values cannot be manually edited',
        );
      if (current.version !== data.version)
        throw new ConflictException(
          'This field changed. Refresh and review again',
        );
      const history = [
        ...(current.history as any[]),
        {
          value: current.value,
          status: current.status,
          actor: req.actor.id,
          reason: data.reason,
          at: new Date().toISOString(),
        },
      ];
      const result = await tx.extractedField.update({
        where: { id },
        data: {
          value: data.value,
          status: data.status,
          approvedBy: data.status === 'APPROVED' ? req.actor.id : null,
          approvedAt: data.status === 'APPROVED' ? new Date() : null,
          version: { increment: 1 },
          history: json(history),
        },
      });
      await tx.icvCase.update({
        where: { id: c.id },
        data: { version: { increment: 1 }, validationVersion: null },
      });
      await audit(
        tx,
        req.actor,
        'field.reviewed',
        id,
        {
          beforeHash: hash(current.value),
          afterHash: hash(data.value),
          status: data.status,
          version: data.version,
          reasonHash: hash(data.reason),
        },
        c.id,
      );
      return result;
    });
  }
  @Post('icv-cases/:id/validations') async validation(
    @Req() req: AuthRequest,
    @Param('id') id: string,
  ) {
    requireRole(req.actor, ['OWNER', 'PREPARER', 'REVIEWER']);
    return transaction(req.actor, async (tx) => {
      const c = await access(req.actor, id, tx);
      own(req.actor, c);
      const findings = await validateCase(c, tx);
      const result = {
        findings,
        runAt: new Date().toISOString(),
        ruleSet: ruleSet.id,
        inputVersion: c.version,
      };
      await tx.icvCase.update({
        where: { id },
        data: { validation: json(result), validationVersion: c.version },
      });
      await audit(tx, req.actor, 'validation.completed', id, { findings }, id);
      return result;
    });
  }
  @Post('icv-cases/:id/calculations') async calculation(
    @Req() req: AuthRequest,
    @Param('id') id: string,
  ) {
    return new LifecycleController().calculate(req, id);
  }
  @Patch('icv-cases/:id/state') async transition(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const data = z
      .object({
        state: z.enum(states),
        version: z.number().int().positive(),
        reason: z.string().min(3).max(500),
      })
      .parse(body);
    return transaction(req.actor, async (tx) => {
      const c = await access(req.actor, id, tx);
      own(req.actor, c);
      requireRole(req.actor, ['OWNER', 'REVIEWER', 'SIGNATORY']);
      writable(c);
      if (c.version !== data.version)
        throw new ConflictException('Case changed; refresh first');
      try {
        assertTransition(c.status, data.state);
      } catch {
        throw new ConflictException('This transition is not allowed');
      }
      if (
        [
          'COMPANY_REVIEW',
          'READY_TO_SHARE',
          'READY_FOR_OFFICIAL_PLATFORM',
          'OFFICIAL_PROCESS_IN_PROGRESS',
          'CERTIFIED',
        ].includes(data.state)
      )
        throw new ConflictException(
          'Use the locked snapshot review and sign-off workflow for this transition',
        );
      await tx.icvCase.update({
        where: { id },
        data: { status: data.state, version: { increment: 1 } },
      });
      await audit(
        tx,
        req.actor,
        'case.state_changed',
        id,
        { from: c.status, to: data.state, reason: data.reason },
        id,
      );
      return { ok: true };
    });
  }
  @Get('certifying-bodies') async bodies() {
    return {
      source: 'https://moiat.gov.ae/en/open-data/national-icv',
      status: 'UNVERIFIED_DIRECTORY',
      retrievedAt: null,
      bodies: await db.tenant.findMany({
        where: { kind: 'CB' },
        select: { id: true, name: true },
      }),
      notice:
        'Fictional collaboration workspaces. Verify authorised bodies on the official directory.',
    };
  }
  @Post('icv-cases/:id/engagements') async share(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    requireRole(req.actor, ['OWNER', 'SIGNATORY']);
    const data = consentSchema.parse(body);
    return transaction(req.actor, async (tx) => {
      const c = await access(req.actor, id, tx);
      own(req.actor, c);
      if (!['READY_TO_SHARE', 'CB_REVIEW'].includes(c.status)) writable(c);
      const cb = await tx.tenant.findFirst({
        where: { id: data.cbTenantId, kind: 'CB' },
      });
      if (!cb) throw new NotFoundException('CB workspace not found');
      const expiresAt = new Date(Date.now() + data.days * 86400000);
      const payload = {
        status: 'INVITED',
        consentBy: req.actor.id,
        consentText: data.purpose,
        expiresAt,
        snapshot: json({
          caseVersion: c.version,
          documentHashes: c.documents.map((d) => d.sha256),
          preliminary: !c.lockedSnapshotId,
          snapshotId: c.lockedSnapshotId,
        }),
      };
      const e = await tx.engagement.upsert({
        where: { caseId_cbTenantId: { caseId: id, cbTenantId: cb.id } },
        create: {
          ...payload,
          tenantId: c.tenantId,
          caseId: id,
          cbTenantId: cb.id,
        },
        update: payload,
      });
      await audit(
        tx,
        req.actor,
        'case.shared',
        e.id,
        { purpose: data.purpose, expiresAt, preliminary: true },
        id,
      );
      return e;
    });
  }
  @Patch('engagements/:id') async engagement(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const { status } = z
      .object({ status: z.enum(['ACTIVE', 'DECLINED', 'REVOKED']) })
      .parse(body);
    const e = await db.engagement.findUnique({ where: { id } });
    if (!e) throw new NotFoundException();
    return transaction({ ...req.actor, tenantId: e.tenantId }, async (tx) => {
      await access(req.actor, e.caseId, tx);
      if (status === 'REVOKED') {
        requireRole(req.actor, ['OWNER', 'SIGNATORY']);
        if (req.actor.tenantId !== e.tenantId) throw new ForbiddenException();
      } else {
        requireRole(req.actor, ['CB_ADMIN', 'CB_REVIEWER']);
        if (req.actor.tenantId !== e.cbTenantId) throw new ForbiddenException();
      }
      const updated = await tx.engagement.update({
        where: { id },
        data: { status },
      });
      await audit(
        tx,
        { ...req.actor, tenantId: e.tenantId },
        'engagement.' + status.toLowerCase(),
        id,
        {},
        e.caseId,
      );
      return updated;
    });
  }
  @Post('icv-cases/:id/queries') async query(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    requireRole(req.actor, ['CB_ADMIN', 'CB_REVIEWER']);
    const data = z
      .object({
        body: z.string().trim().min(5).max(4000),
        anchor: z.string().max(200).optional(),
      })
      .parse(body);
    const prior = await access(req.actor, id);
    return transaction(
      { ...req.actor, tenantId: prior.tenantId },
      async (tx) => {
        const c = await access(req.actor, id, tx);
        if (
          !c.engagements.some(
            (e) =>
              e.cbTenantId === req.actor.tenantId &&
              e.status === 'ACTIVE' &&
              e.expiresAt > new Date(),
          )
        )
          throw new ForbiddenException('Accept the engagement first');
        const q = await tx.reviewQuery.create({
          data: {
            ...data,
            tenantId: c.tenantId,
            caseId: id,
            authorId: req.actor.id,
          },
        });
        await audit(
          tx,
          { ...req.actor, tenantId: c.tenantId },
          'review.query.created',
          q.id,
          {},
          id,
        );
        return q;
      },
    );
  }
  @Post('review-queries/:id/responses') async respond(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const data = z
      .object({
        body: z.string().trim().min(3).max(4000),
        resolve: z.boolean().default(false),
      })
      .parse(body);
    const q = await db.reviewQuery.findUnique({ where: { id } });
    if (!q) throw new NotFoundException();
    return transaction({ ...req.actor, tenantId: q.tenantId }, async (tx) => {
      await access(req.actor, q.caseId, tx);
      requireRole(req.actor, [
        'OWNER',
        'PREPARER',
        'REVIEWER',
        'CB_ADMIN',
        'CB_REVIEWER',
      ]);
      if (data.resolve && req.actor.kind !== 'CB')
        throw new ForbiddenException('Only the CB can resolve a query');
      const current = await tx.reviewQuery.findUniqueOrThrow({ where: { id } });
      const responses = [
        ...(current.responses as any[]),
        {
          body: data.body,
          actor: req.actor.name,
          at: new Date().toISOString(),
        },
      ];
      const result = await tx.reviewQuery.update({
        where: { id },
        data: {
          responses: json(responses),
          status: data.resolve ? 'RESOLVED' : 'ANSWERED',
        },
      });
      await audit(
        tx,
        { ...req.actor, tenantId: q.tenantId },
        data.resolve ? 'review.query.resolved' : 'review.query.responded',
        id,
        {},
        q.caseId,
      );
      return result;
    });
  }
  @Post('icv-cases/:id/scenarios') async scenario(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    requireRole(req.actor, [...writer]);
    const data = scenarioSchema.parse(body);
    return transaction(req.actor, async (tx) => {
      const c = await access(req.actor, id, tx);
      own(req.actor, c);
      if (data.targetYear <= Number(c.periodEnd.slice(0, 4)))
        throw new BadRequestException(
          'Scenario must apply to a future financial year',
        );
      const s = await tx.scenario.create({
        data: {
          ...data,
          tenantId: c.tenantId,
          caseId: id,
          assumptions: json(data.assumptions),
        },
      });
      await audit(tx, req.actor, 'scenario.created', s.id, {}, id);
      return s;
    });
  }
  @Post('icv-cases/:id/certificates') async certificate(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    requireRole(req.actor, ['OWNER', 'SIGNATORY', 'CB_ADMIN', 'CB_REVIEWER']);
    const data = certificateSchema.parse(body);
    const prior = await access(req.actor, id);
    return transaction(
      { ...req.actor, tenantId: prior.tenantId },
      async (tx) => {
        const c = await access(req.actor, id, tx);
        if (req.actor.tenantId !== c.tenantId) assertActiveCB(req.actor, c);
        else own(req.actor, c);
        if (c.status === 'WITHDRAWN')
          throw new ConflictException('Case is withdrawn');
        if (
          data.replacesId &&
          !c.certificates.some(
            (cert) =>
              cert.id === data.replacesId && cert.lifecycleStatus === 'CURRENT',
          )
        )
          throw new ConflictException(
            'Replacement must reference the current certificate in this case',
          );
        if (
          c.certificates.some(
            (cert) =>
              cert.documentId === data.documentId ||
              (cert.number === data.number && cert.issuer === data.issuer),
          )
        )
          throw new ConflictException('Certificate already registered');
        const d = c.documents.find(
          (d) =>
            d.id === data.documentId &&
            d.requirementKey === 'official_certificate' &&
            cleanDocument(d),
        );
        if (!d)
          throw new BadRequestException(
            'Upload the issued certificate and wait for scanning',
          );
        const cert = await tx.certificate.create({
          data: {
            ...data,
            tenantId: c.tenantId,
            caseId: id,
            recordedBy: req.actor.id,
          },
        });
        await audit(
          tx,
          { ...req.actor, tenantId: c.tenantId },
          'certificate.recorded',
          cert.id,
          { provenance: 'COMPANY_RECORDED_UNVERIFIED' },
          id,
        );
        return { ...cert, verification: 'COMPANY_RECORDED_UNVERIFIED' };
      },
    );
  }
  @Get('icv-cases/:id/audit-events') async events(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Query('cursor') cursor?: string,
  ) {
    const c = await access(req.actor, id);
    const cursorId = cursor ? z.uuid().parse(cursor) : undefined;
    return (
      await db.auditEvent.findMany({
        where: { caseId: id, tenantId: c.tenantId },
        orderBy: { sequence: 'desc' },
        take: 200,
        ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
      })
    ).map((e) => ({ ...e, sequence: e.sequence.toString() }));
  }
  @Get('icv-cases/:id/exports') async exportCase(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const c = await access(req.actor, id);
    const docs = c.documents.filter(cleanDocument);
    if (docs.reduce((n, d) => n + d.bytes, 0) > 100 * 1024 * 1024)
      throw new BadRequestException(
        'POC export limit: 100 MB. Download larger documents individually',
      );
    const manifest = {
      schemaVersion: '1.0',
      kind: 'PRELIMINARY_EVIDENCE_PACK',
      label:
        'Preparation evidence only. No verified calculation or official template.',
      caseId: id,
      createdAt: new Date().toISOString(),
      ruleSet,
      files: docs.map((d) => ({
        path: `evidence/${d.id}-${d.name}`,
        sha256: d.sha256,
        version: d.version,
      })),
      exclusions: [
        'Scenario assumptions',
        'Unscanned or quarantined documents',
        'Official workbook pending verification',
      ],
    };
    await transaction({ ...req.actor, tenantId: c.tenantId }, (tx) =>
      audit(
        tx,
        { ...req.actor, tenantId: c.tenantId },
        'case.exported',
        id,
        { files: docs.length },
        id,
      ),
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="qeemahflow-evidence.zip"',
    );
    res.type('application/zip');
    const zip = archiver('zip', { zlib: { level: 6 } });
    zip.on('error', () => res.destroy());
    zip.pipe(res);
    zip.append(JSON.stringify(manifest, null, 2), { name: 'manifest.json' });
    const { scenarios: _scenarios, ...snapshot } = publicCase(c);
    zip.append(JSON.stringify(snapshot, null, 2), { name: 'case.json' });
    zip.append(JSON.stringify(c.validation || { status: 'NOT_RUN' }, null, 2), {
      name: 'validation-report.json',
    });
    for (const d of docs)
      zip.append(await getObject(d.objectKey), {
        name: `evidence/${d.id}-${d.name}`,
      });
    await zip.finalize();
  }
  @Get('admin/rule-sets') rules(@Req() req: AuthRequest) {
    return {
      rules: [ruleSet],
      canAdminister: req.actor.role === 'PLATFORM_ADMIN',
      activationAvailable: true,
      resourceEndpoint: '/api/v1/resources',
    };
  }
  @Post('admin/rule-sets/:id/activate') activate(@Req() req: AuthRequest) {
    requireRole(req.actor, ['PLATFORM_ADMIN']);
    throw new ConflictException(
      'Use /admin/resources/:id/activate with a reviewed resource UUID',
    );
  }
}
@Module({
  controllers: [
    PublicController,
    ApiController,
    IdentityController,
    TeamController,
    DocumentToolsController,
    LifecycleController,
    DemoController,
    ResourceController,
    NotificationController,
    OperationsController,
    AdministrationController,
    CbReviewController,
  ],
  providers: [AuthGuard],
})
class AppModule {}
async function main() {
  assertProductionConfiguration();
  if (
    process.env.DEMO_MODE === 'true' &&
    process.env.NODE_ENV === 'production' &&
    process.env.ALLOW_SYNTHETIC_DEMO !== 'true'
  )
    throw new Error(
      'Explicit ALLOW_SYNTHETIC_DEMO is required for a production build running demo auth',
    );
  const app = await NestFactory.create(AppModule);
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cookieParser());
  app.use('/api', (_req: Request, res: Response, next: () => void) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use(
    rateLimit({
      windowMs: 60000,
      limit: 300,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
    }),
  );
  app.useGlobalFilters(new Problems());
  app.useGlobalInterceptors(new IdempotencyInterceptor());
  await db.$connect();
  await initStorage();
  await recoverJobs();
  await app.listen(Number(process.env.PORT || 4110), '0.0.0.0');
  const queue = await startQueue();
  const timer = setInterval(() => {
    void queue.dispatch().catch(() => console.error('worker_loop_failed'));
    void processLifecycle().catch(() => console.error('lifecycle_tick_failed'));
  }, 2000);
  const shutdown = async () => {
    clearInterval(timer);
    await queue.close();
    await app.close();
    await db.$disconnect();
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown());
  process.on('SIGINT', () => void shutdown());
}
void main();
