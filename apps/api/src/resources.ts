import {
  Controller,
  Get,
  Post,
  Patch,
  Req,
  Res,
  Body,
  Param,
  Query,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import { verifyFixtures, type FormulaDefinition } from '@qeemah/rules';
import { AuthGuard, requireRole, type AuthRequest } from './auth';
import { db, transaction, audit, json } from './database';
import { getObject, putObject, scan, sha256, inspect } from './storage';
import { access } from './access';
import { formulaActivationErrors } from './assurance';
const expression: any = z.lazy(() =>
  z.union([
    z
      .object({
        op: z.literal('if'),
        comparison: z.enum(['lt', 'lte', 'eq', 'gte', 'gt']),
        left: expression,
        right: expression,
        yes: expression,
        no: expression,
      })
      .strict(),
    z
      .object({
        op: z.literal('input'),
        key: z.string().regex(/^[a-z][a-z0-9_.]{0,99}$/),
      })
      .strict(),
    z
      .object({
        op: z.literal('constant'),
        value: z.string().regex(/^-?(?:\d{1,15}(?:\.\d{1,10})?|\.\d{1,10})$/),
      })
      .strict(),
    z
      .object({
        op: z.enum(['add', 'subtract', 'multiply', 'divide', 'min', 'max']),
        args: z.array(expression).min(2).max(30),
      })
      .strict(),
  ]),
);
export const formulaSchema = z
  .object({
    components: z
      .array(
        z.object({
          id: z.string().max(50),
          name: z.string().max(100),
          nameAr: z.string().max(100),
          expression,
          source: z.url(),
        }),
      )
      .min(1)
      .max(30),
    maximumScore: z.number().min(0).max(200).optional(),
    companyType: z.enum(['GOODS_MANUFACTURER', 'SERVICE_PROVIDER']).optional(),
    rounding: z.number().int().min(0).max(6),
    fixtures: z
      .array(
        z.object({
          name: z.string().max(100),
          inputs: z.record(z.string(), z.string()),
          expected: z.string(),
        }),
      )
      .min(2)
      .max(100),
    workbookHash: z.string().regex(/^[a-f0-9]{64}$/),
    workbookResourceId: z.uuid().optional(),
    practitioner: z
      .object({
        name: z.string().min(3),
        reference: z.string().min(10),
        approvedAt: z.iso.date(),
      })
      .nullable(),
    cellMappings: z
      .array(
        z.object({
          key: z.string(),
          sheet: z.string(),
          cell: z.string().regex(/^[A-Z]{1,3}[1-9][0-9]{0,5}$/),
        }),
      )
      .max(2000)
      .optional(),
  })
  .strict();
const source = z.url().refine((value) => {
  const u = new URL(value);
  return (
    u.protocol === 'https:' &&
    ['moiat.gov.ae', 'www.moiat.gov.ae'].includes(u.hostname)
  );
}, 'Use an official MoIAT source URL');
@Controller('api/v1')
@UseGuards(AuthGuard)
export class ResourceController {
  @Get('resources') async list(@Req() req: AuthRequest) {
    const rows = await db.regulatoryResource.findMany({
      where: req.actor.role === 'PLATFORM_ADMIN' ? {} : { status: 'ACTIVE' },
      include: { approvals: true },
      orderBy: { retrievedAt: 'desc' },
    });
    return rows.map(({ objectKey: _key, ...r }) => ({
      ...r,
      stale:
        r.kind === 'DIRECTORY' &&
        Date.now() - r.retrievedAt.getTime() > 30 * 86400000,
    }));
  }
  @Post('admin/resources') async create(
    @Req() req: AuthRequest,
    @Body() body: unknown,
  ) {
    requireRole(req.actor, ['PLATFORM_ADMIN']);
    const data = z
      .object({
        kind: z.enum(['GUIDELINE', 'DIRECTORY', 'FORMULA']),
        name: z.string().trim().min(3).max(160),
        url: source,
        checksum: z.string().regex(/^[a-f0-9]{64}$/),
        version: z.string().min(1).max(50),
        effectiveFrom: z.iso.date(),
        metadata: z.record(z.string(), z.unknown()),
      })
      .strict()
      .parse(body);
    if (data.kind === 'FORMULA') formulaSchema.parse(data.metadata);
    if (data.kind === 'DIRECTORY')
      z.object({
        bodies: z
          .array(
            z.object({
              name: z.string().min(3),
              email: z.email().optional(),
              website: z.url().optional(),
              status: z.literal('AUTHORISED'),
            }),
          )
          .min(1)
          .max(200),
      }).parse(data.metadata);
    return transaction(req.actor, async (tx) => {
      const r = await tx.regulatoryResource.create({
        data: {
          ...data,
          metadata: json(data.metadata),
          createdBy: req.actor.id,
        },
      });
      await audit(tx, req.actor, 'resource.created', r.id, {
        kind: r.kind,
        checksum: r.checksum,
      });
      return r;
    });
  }
  @Post('admin/resources/workbook')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 20 * 1024 * 1024, files: 1 },
    }),
  )
  async workbook(
    @Req() req: AuthRequest,
    @UploadedFile() file: Express.Multer.File,
    @Body() body: any,
  ) {
    requireRole(req.actor, ['PLATFORM_ADMIN']);
    const data = z
      .object({
        name: z.string().min(3).max(160),
        url: source,
        version: z.string().min(1).max(50),
        effectiveFrom: z.iso.date(),
        permissionReference: z.string().min(10).max(1000),
      })
      .parse(body);
    if (
      !file ||
      inspect(file.originalname, file.buffer) !==
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    )
      throw new BadRequestException('Upload the official XLSX workbook');
    if (!(await scan(file.buffer)))
      throw new BadRequestException('Workbook failed malware scanning');
    const form = new FormData();
    form.set(
      'file',
      new Blob([new Uint8Array(file.buffer)]),
      file.originalname,
    );
    const inspected = await fetch(process.env.AI_WORKER_URL + '/extract', {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(180000),
    });
    if (!inspected.ok)
      throw new BadRequestException(
        'Workbook contains unsupported active content or exceeds limits',
      );
    const objectKey = 'resources/' + randomUUID();
    await putObject(objectKey, file.buffer);
    return transaction(req.actor, async (tx) => {
      const { permissionReference, ...props } = data;
      const resource = await tx.regulatoryResource.create({
        data: {
          ...props,
          kind: 'WORKBOOK',
          checksum: sha256(file.buffer),
          metadata: { permissionReference, originalName: file.originalname },
          objectKey,
          createdBy: req.actor.id,
        },
      });
      await audit(tx, req.actor, 'resource.workbook_uploaded', resource.id, {
        checksum: resource.checksum,
      });
      const { objectKey: _key, ...safe } = resource;
      return safe;
    });
  }
  @Patch('admin/resources/:id') async revise(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    requireRole(req.actor, ['PLATFORM_ADMIN']);
    const data = z
      .object({
        metadata: z.record(z.string(), z.unknown()),
        version: z.string().min(1).max(50),
      })
      .strict()
      .parse(body);
    return transaction(req.actor, async (tx) => {
      const r = await tx.regulatoryResource.findUnique({ where: { id } });
      if (!r || r.status !== 'DRAFT')
        throw new ConflictException('Only draft resources can be revised');
      if (r.kind === 'FORMULA') formulaSchema.parse(data.metadata);
      if (r.kind === 'DIRECTORY')
        throw new ConflictException(
          'Register a new directory snapshot to preserve its source checksum',
        );
      await tx.resourceApproval.deleteMany({ where: { resourceId: id } });
      const result = await tx.regulatoryResource.update({
        where: { id },
        data: { version: data.version, metadata: json(data.metadata) },
      });
      await audit(tx, req.actor, 'resource.draft_revised', id, {
        version: data.version,
        approvalsReset: true,
      });
      const { objectKey: _key, ...safe } = result;
      return safe;
    });
  }
  @Post('admin/resources/:id/test') async test(
    @Req() req: AuthRequest,
    @Param('id') id: string,
  ) {
    requireRole(req.actor, ['PLATFORM_ADMIN']);
    const r = await db.regulatoryResource.findUnique({ where: { id } });
    if (!r || r.kind !== 'FORMULA') throw new NotFoundException();
    const definition = formulaSchema.parse(r.metadata) as FormulaDefinition;
    return {
      resourceId: id,
      fixtures: verifyFixtures(definition),
      errors: formulaActivationErrors(
        definition,
        definition.workbookResourceId
          ? await db.regulatoryResource.findUnique({
              where: { id: definition.workbookResourceId },
            })
          : null,
      ),
    };
  }
  @Post('admin/resources/:id/approve') async approve(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    requireRole(req.actor, ['PLATFORM_ADMIN']);
    const { note } = z
      .object({ note: z.string().trim().min(20).max(2000) })
      .parse(body);
    return transaction(req.actor, async (tx) => {
      const r = await tx.regulatoryResource.findUnique({ where: { id } });
      if (!r || r.status !== 'DRAFT')
        throw new ConflictException('Only draft resources may be reviewed');
      if (r.createdBy === req.actor.id)
        throw new ConflictException(
          'The uploader cannot approve their own resource',
        );
      await tx.resourceApproval.create({
        data: { resourceId: id, actorId: req.actor.id, note },
      });
      await audit(tx, req.actor, 'resource.approved', id, { note });
      return { ok: true };
    });
  }
  @Post('admin/resources/:id/activate') async activate(
    @Req() req: AuthRequest,
    @Param('id') id: string,
  ) {
    requireRole(req.actor, ['PLATFORM_ADMIN']);
    return transaction(req.actor, async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(654829)`;
      const r = await tx.regulatoryResource.findUnique({
        where: { id },
        include: { approvals: true },
      });
      if (!r || r.status !== 'DRAFT')
        throw new ConflictException('Resource is not a draft');
      if (r.approvals.length < 2)
        throw new ConflictException(
          'Two different reviewers must approve before activation',
        );
      if (r.kind === 'FORMULA') {
        const definition = formulaSchema.parse(r.metadata) as FormulaDefinition;
        const errors = formulaActivationErrors(
          definition,
          definition.workbookResourceId
            ? await tx.regulatoryResource.findUnique({
                where: { id: definition.workbookResourceId },
              })
            : null,
        );
        if (errors.length) throw new ConflictException(errors.join('; '));
      }
      // Old resources are retained, but their active use is explicitly superseded.
      await tx.regulatoryResource.updateMany({
        where: {
          kind: r.kind,
          status: 'ACTIVE',
          ...(r.kind === 'FORMULA'
            ? {
                metadata: {
                  path: ['companyType'],
                  equals: (r.metadata as any).companyType,
                },
              }
            : {}),
        },
        data: { status: 'SUPERSEDED' },
      });
      await tx.regulatoryResource.update({
        where: { id },
        data: { status: 'ACTIVE' },
      });
      await audit(tx, req.actor, 'resource.activated', id, {
        checksum: r.checksum,
        approvers: r.approvals.map((a) => a.actorId),
      });
      return { ok: true };
    });
  }
  @Post('admin/resources/:id/revoke') async revoke(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    requireRole(req.actor, ['PLATFORM_ADMIN']);
    const { reason } = z
      .object({ reason: z.string().trim().min(20).max(2000) })
      .strict()
      .parse(body);
    return transaction(req.actor, async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(654829)`;
      const resource = await tx.regulatoryResource.findUnique({
        where: { id },
      });
      if (!resource || !['ACTIVE', 'SUPERSEDED'].includes(resource.status))
        throw new ConflictException('Only activated resources can be revoked');
      await tx.regulatoryResource.update({
        where: { id },
        data: { status: 'REVOKED' },
      });
      if (resource.kind === 'WORKBOOK') {
        await tx.regulatoryResource.updateMany({
          where: {
            kind: 'FORMULA',
            status: { in: ['ACTIVE', 'SUPERSEDED'] },
            metadata: { path: ['workbookResourceId'], equals: id },
          },
          data: { status: 'REVOKED' },
        });
      }
      await audit(tx, req.actor, 'resource.revoked', id, { reason });
      return { ok: true };
    });
  }
  @Post('admin/resources/:id/check-source') async checkSource(
    @Req() req: AuthRequest,
    @Param('id') id: string,
  ) {
    requireRole(req.actor, ['PLATFORM_ADMIN']);
    const r = await db.regulatoryResource.findUnique({ where: { id } });
    if (!r) throw new NotFoundException();
    source.parse(r.url);
    const response = await fetch(r.url, {
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok)
      throw new BadRequestException('Official resource could not be retrieved');
    const reader = response.body!.getReader();
    const parts: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 20 * 1024 * 1024) {
        await reader.cancel();
        throw new BadRequestException('Source exceeds retrieval limit');
      }
      parts.push(value);
    }
    const checksum = sha256(Buffer.concat(parts));
    await transaction(req.actor, (tx) =>
      audit(
        tx,
        req.actor,
        checksum === r.checksum
          ? 'resource.source_unchanged'
          : 'resource.changed',
        id,
        { checksum },
      ),
    );
    return { changed: checksum !== r.checksum, checksum, activated: false };
  }
  @Get('directory') async directory() {
    const r = await db.regulatoryResource.findFirst({
      where: { kind: 'DIRECTORY', status: 'ACTIVE' },
      orderBy: { retrievedAt: 'desc' },
    });
    return r
      ? {
          bodies: (r.metadata as any).bodies,
          source: r.url,
          retrievedAt: r.retrievedAt,
          stale: Date.now() - r.retrievedAt.getTime() > 30 * 86400000,
          status: 'REVIEWED_OFFICIAL_SNAPSHOT',
        }
      : {
          bodies: [],
          source: 'https://moiat.gov.ae/en/open-data/national-icv',
          status: 'AWAITING_REVIEWED_SNAPSHOT',
          stale: true,
        };
  }
  @Get('icv-cases/:id/report') async report(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Query('language') language = 'en',
    @Res() res: Response,
  ) {
    const c = await access(req.actor, id);
    const ar = language === 'ar';
    const lines = [
      `${c.entity.name} | ${c.periodStart} — ${c.periodEnd}`,
      ar
        ? 'منصة إعداد مستقلة — ليست شهادة رسمية'
        : 'Independent preparation platform — not an official certificate',
      ...((c.validation as any)?.findings?.map(
        (f: any) => `${f.outcome}: ${ar ? f.ar : f.en}`,
      ) || []),
      ...c.fields
        .filter((f) => f.status === 'APPROVED')
        .map((f) => `${f.key}: ${f.value} [${f.source}]`),
      ...c.requirements
        .filter((r) => r.status === 'WAIVED')
        .map((r) => `WAIVER / استثناء: ${r.key}: ${r.reason}`),
    ];
    const response = await fetch(process.env.AI_WORKER_URL + '/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: ar
          ? 'تقرير الإعداد والمطابقة'
          : 'Preparation and reconciliation report',
        language: ar ? 'ar' : 'en',
        lines: lines.slice(0, 2000),
      }),
      signal: AbortSignal.timeout(45000),
    });
    if (!response.ok)
      throw new ConflictException('Report renderer unavailable');
    await transaction({ ...req.actor, tenantId: c.tenantId }, (tx) =>
      audit(
        tx,
        { ...req.actor, tenantId: c.tenantId },
        'report.exported',
        id,
        { language },
        id,
      ),
    );
    res
      .type('application/pdf')
      .setHeader(
        'Content-Disposition',
        'attachment; filename="qeemahflow-report.pdf"',
      );
    res.send(Buffer.from(await response.arrayBuffer()));
  }
  @Get('icv-cases/:id/workbook') async workingWorkbook(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const c = await access(req.actor, id);
    const workbook = new ExcelJS.Workbook();
    const summary = workbook.addWorksheet('Preparation');
    summary.addRows([
      ['QeemahFlow working paper — NOT an official template'],
      ['Entity', c.entity.name],
      ['Period', c.periodStart, c.periodEnd],
      ['Status', c.status],
      [
        'Estimate',
        (c.calculations[0]?.result as any)?.score ||
          'Disabled: no verified calculation',
      ],
    ]);
    const fields = workbook.addWorksheet('Reviewed inputs');
    fields.addRow([
      'Field',
      'Value',
      'Source',
      'Document version',
      'Approval actor',
    ]);
    for (const f of c.fields.filter((f) => f.status === 'APPROVED'))
      fields.addRow([
        f.key,
        f.value,
        f.source,
        c.documents.find((d) => d.id === f.documentId)?.version,
        f.approvedBy,
      ]);
    const checks = workbook.addWorksheet('Validation');
    checks.addRow(['Rule', 'Outcome', 'English', 'Arabic']);
    for (const f of (c.validation as any)?.findings || [])
      checks.addRow([f.id, f.outcome, f.en, f.ar]);
    for (const imp of c.imports.filter((i) => i.status === 'APPROVED')) {
      const sheet = workbook.addWorksheet(imp.kind + '-' + imp.id.slice(0, 5));
      const rows = imp.rows as any[];
      if (rows.length) {
        const keys = Object.keys(rows[0]);
        sheet.addRow(keys);
        for (const row of rows) sheet.addRow(keys.map((k) => String(row[k])));
      }
    }
    await transaction({ ...req.actor, tenantId: c.tenantId }, (tx) =>
      audit(
        tx,
        { ...req.actor, tenantId: c.tenantId },
        'working_workbook.exported',
        id,
        {},
        id,
      ),
    );
    res
      .type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .setHeader(
        'Content-Disposition',
        'attachment; filename="qeemahflow-working-paper.xlsx"',
      );
    res.send(Buffer.from(await workbook.xlsx.writeBuffer()));
  }
  @Get('icv-cases/:id/official-workbook') async officialWorkbook(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const c = await access(req.actor, id);
    const run = c.calculations[0];
    const snapshot = c.snapshots.find((s) => s.id === c.lockedSnapshotId);
    if (
      !run ||
      !snapshot ||
      !['COMPANY_SIGNED', 'CB_REVIEWED'].includes(snapshot.stage) ||
      (snapshot.payload as any)?.calculation?.id !== run.id ||
      formulaActivationErrors(
        (
          await db.regulatoryResource.findUniqueOrThrow({
            where: { id: run.resourceId },
          })
        ).metadata as unknown as FormulaDefinition,
        await db.regulatoryResource.findUnique({
          where: {
            id: (
              (
                await db.regulatoryResource.findUniqueOrThrow({
                  where: { id: run.resourceId },
                })
              ).metadata as any
            ).workbookResourceId,
          },
        }),
        true,
      ).length
    )
      throw new ConflictException(
        'An approved calculation snapshot is required',
      );
    const formula = await db.regulatoryResource.findUniqueOrThrow({
      where: { id: run.resourceId },
    });
    const definition = formula.metadata as unknown as FormulaDefinition;
    if (!['ACTIVE', 'SUPERSEDED'].includes(formula.status))
      throw new ConflictException('Formula has been withdrawn');
    const workbook = await db.regulatoryResource.findUnique({
      where: { id: definition.workbookResourceId },
    });
    if (
      !workbook?.objectKey ||
      !['ACTIVE', 'SUPERSEDED'].includes(workbook.status) ||
      workbook.checksum !== definition.workbookHash ||
      !definition.cellMappings?.length
    )
      throw new ConflictException(
        'Approved workbook and cell mappings required',
      );
    const form = new FormData();
    if (
      definition.cellMappings.some(
        (m) => typeof (run.inputs as any)[m.key] !== 'string',
      )
    )
      throw new ConflictException(
        'Workbook mapping references a missing approved input',
      );
    form.set(
      'file',
      new Blob([new Uint8Array(await getObject(workbook.objectKey))]),
      'official.xlsx',
    );
    form.set(
      'mapping',
      JSON.stringify(
        definition.cellMappings.map((m) => ({
          ...m,
          value: (run.inputs as any)[m.key] ?? '',
        })),
      ),
    );
    const response = await fetch(process.env.AI_WORKER_URL + '/fill-workbook', {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(60000),
    });
    if (!response.ok)
      throw new ConflictException(
        'Official workbook mapping could not be completed safely',
      );
    await transaction({ ...req.actor, tenantId: c.tenantId }, (tx) =>
      audit(
        tx,
        { ...req.actor, tenantId: c.tenantId },
        'official_workbook.exported',
        id,
        { workbookHash: workbook.checksum, calculationRunId: run.id },
        id,
      ),
    );
    res
      .type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .setHeader(
        'Content-Disposition',
        'attachment; filename="icv-official-template-populated.xlsx"',
      );
    res.send(Buffer.from(await response.arrayBuffer()));
  }
}
