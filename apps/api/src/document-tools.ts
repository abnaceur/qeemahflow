import {
  Controller,
  Get,
  Post,
  Patch,
  Req,
  Res,
  Param,
  Body,
  Query,
  UseGuards,
  BadRequestException,
  NotFoundException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { randomBytes } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import {
  importKinds,
  importColumns,
  mapImport,
  aggregateImport,
  type ImportKind,
  hash,
  checklist,
} from '@qeemah/rules';
import { AuthGuard, type AuthRequest, requireRole } from './auth';
import { access, own, writable, cleanDocument } from './access';
import { db, transaction, audit, json } from './database';
import { getObject } from './storage';
const secret = () =>
  Buffer.from(process.env.EVIDENCE_ENCRYPTION_KEY || '', 'hex');
async function documentAccess(req: AuthRequest, id: string) {
  if (!z.uuid().safeParse(id).success) throw new NotFoundException();
  const d = await db.document.findUnique({ where: { id } });
  if (!d || d.deletedAt) throw new NotFoundException();
  const c = await access(req.actor, d.caseId);
  if (!cleanDocument(d))
    throw new ConflictException('Evidence has not passed scanning');
  return { d, c };
}
@Controller('api/v1')
@UseGuards(AuthGuard)
export class DocumentToolsController {
  @Get('documents/:id/extraction') async extraction(
    @Req() req: AuthRequest,
    @Param('id') id: string,
  ) {
    const { d } = await documentAccess(req, id);
    return {
      id: d.id,
      name: d.name,
      version: d.version,
      sha256: d.sha256,
      extraction: d.extraction,
    };
  }
  @Post('documents/:id/access-token') async token(
    @Req() req: AuthRequest,
    @Param('id') id: string,
  ) {
    await documentAccess(req, id);
    const token = await new SignJWT({
      documentId: id,
      actorId: req.actor.id,
      nonce: randomBytes(8).toString('hex'),
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(secret());
    return {
      url: `/api/v1/documents/${id}/preview?token=${token}`,
      expiresIn: 300,
    };
  }
  @Get('documents/:id/preview') async preview(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Query('page') page = '1',
    @Query('token') token: string | undefined,
    @Res() res: Response,
  ) {
    const { d, c } = await documentAccess(req, id);
    if (token) {
      const { payload } = await jwtVerify(token, secret(), {
        algorithms: ['HS256'],
      });
      if (payload.actorId !== req.actor.id || payload.documentId !== id)
        throw new ForbiddenException('Token is not valid for this viewer');
    }
    if (!['application/pdf', 'image/png', 'image/jpeg'].includes(d.mime))
      throw new BadRequestException(
        'Use the table viewer for spreadsheet files',
      );
    const n = z.coerce.number().int().min(1).max(100).parse(page);
    const form = new FormData();
    form.set(
      'file',
      new Blob([new Uint8Array(await getObject(d.objectKey))], {
        type: d.mime,
      }),
      d.name,
    );
    form.set('page', String(n));
    const response = await fetch(process.env.AI_WORKER_URL + '/preview', {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(45000),
    });
    if (!response.ok)
      throw new BadRequestException('Page preview is unavailable');
    await transaction({ ...req.actor, tenantId: c.tenantId }, (tx) =>
      audit(
        tx,
        { ...req.actor, tenantId: c.tenantId },
        'document.viewed',
        id,
        { page: n },
        c.id,
      ),
    );
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.type('image/png').send(Buffer.from(await response.arrayBuffer()));
  }
  @Get('documents/:id/compare/:otherId') async compare(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Param('otherId') otherId: string,
  ) {
    const { d, c } = await documentAccess(req, id);
    const other = await documentAccess(req, otherId);
    if (other.c.id !== c.id || other.d.requirementKey !== d.requirementKey)
      throw new BadRequestException(
        'Compare versions of the same case requirement',
      );
    const values = (documentId: string) =>
      new Map(
        c.fields
          .filter((f) => f.documentId === documentId)
          .map((f) => [f.key, f.value]),
      );
    const a = values(id),
      b = values(otherId);
    return {
      before: { id, name: d.name, version: d.version },
      after: { id: otherId, name: other.d.name, version: other.d.version },
      changes: [...new Set([...a.keys(), ...b.keys()])]
        .map((key) => ({
          key,
          before: a.get(key) || null,
          after: b.get(key) || null,
        }))
        .filter((r) => r.before !== r.after),
    };
  }
  @Post('icv-cases/:id/imports') async createImport(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    requireRole(req.actor, ['OWNER', 'PREPARER']);
    const data = z
      .object({
        documentId: z.uuid(),
        sheet: z.string().min(1),
        kind: z.enum(importKinds),
        mapping: z.record(z.string(), z.number().int().min(0).max(99)),
        templateName: z.string().trim().min(2).max(100).optional(),
      })
      .strict()
      .parse(body);
    return transaction(req.actor, async (tx) => {
      const c = await access(req.actor, id, tx);
      own(req.actor, c);
      writable(c);
      const d = c.documents.find(
        (d) => d.id === data.documentId && cleanDocument(d),
      );
      if (!d) throw new BadRequestException('Scanned document required');
      const table = (d.extraction as any)?.tables?.find(
        (t: any) => t.sheet === data.sheet,
      );
      if (!table) throw new BadRequestException('Sheet not found');
      for (const key of Object.keys(data.mapping))
        if (!importColumns[data.kind].includes(key))
          throw new BadRequestException('Unknown mapping field');
      if (!('amount' in data.mapping))
        throw new BadRequestException('Map the amount column');
      const result = mapImport(
        data.kind,
        table.rows,
        data.mapping,
        c.periodEnd,
        c.periodStart,
      );
      const imp = await tx.financialImport.create({
        data: {
          tenantId: c.tenantId,
          caseId: id,
          documentId: d.id,
          kind: data.kind,
          mapping: json({ sheet: data.sheet, columns: data.mapping }),
          rows: json(result.rows),
          errors: json(result.errors),
          totals: json(result.totals),
        },
      });
      if (data.templateName)
        await tx.mappingTemplate.upsert({
          where: {
            tenantId_name: { tenantId: c.tenantId, name: data.templateName },
          },
          create: {
            tenantId: c.tenantId,
            name: data.templateName,
            kind: data.kind,
            mapping: json(data.mapping),
          },
          update: { kind: data.kind, mapping: json(data.mapping) },
        });
      await tx.icvCase.update({
        where: { id },
        data: { version: { increment: 1 }, validationVersion: null },
      });
      await audit(
        tx,
        req.actor,
        'import.created',
        imp.id,
        {
          kind: data.kind,
          rows: result.rows.length,
          errors: result.errors.length,
        },
        id,
      );
      return imp;
    });
  }
  @Get('mapping-templates') mappings(@Req() req: AuthRequest) {
    return db.mappingTemplate.findMany({
      where: { tenantId: req.actor.tenantId },
    });
  }
  @Get('import-columns') columns() {
    return importColumns;
  }
  @Patch('imports/:id') async approve(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    requireRole(req.actor, ['OWNER', 'REVIEWER']);
    const { decision } = z
      .object({ decision: z.enum(['APPROVED', 'REJECTED']) })
      .parse(body);
    const imp = await db.financialImport.findFirst({
      where: { id, tenantId: req.actor.tenantId },
    });
    if (!imp) throw new NotFoundException();
    return transaction(req.actor, async (tx) => {
      const c = await access(req.actor, imp.caseId, tx);
      own(req.actor, c);
      writable(c);
      const current = c.imports.find((i) => i.id === id)!;
      if (decision === 'APPROVED' && (current.errors as any[]).length)
        throw new ConflictException('Resolve import errors before approval');
      const latest = c.documents.find(
        (d) =>
          d.requirementKey ===
          c.documents.find((d) => d.id === imp.documentId)?.requirementKey,
      );
      if (latest?.id !== imp.documentId)
        throw new ConflictException('Import uses superseded evidence');
      if (!latest || !cleanDocument(latest))
        throw new ConflictException(
          'Clean current source evidence is required',
        );
      const affected =
        decision === 'APPROVED'
          ? c.imports
              .filter((i) => i.kind === imp.kind && i.status === 'APPROVED')
              .map((i) => i.id)
              .concat(id)
          : [id];
      await tx.extractedField.updateMany({
        where: {
          caseId: c.id,
          method: { startsWith: 'approved-import/' },
          OR: affected.map((importId) => ({
            source: { startsWith: `Import ${importId},` },
          })),
        },
        data: { status: 'REJECTED' },
      });
      if (decision === 'APPROVED') {
        const columns = importColumns[imp.kind as ImportKind];
        const checked = mapImport(
          imp.kind as ImportKind,
          (imp.rows as any[]).map((row) =>
            columns.map((key) => row[key] ?? ''),
          ),
          Object.fromEntries(columns.map((key, i) => [key, i])),
          c.periodEnd,
          c.periodStart,
        );
        if (checked.errors.length)
          throw new ConflictException({
            message: 'Re-import source data under current validation rules',
            errors: checked.errors,
          });
        const aggregate = aggregateImport(
          imp.kind as ImportKind,
          checked.rows,
          c.entity.companyType,
        );
        await tx.financialImport.updateMany({
          where: { caseId: c.id, kind: imp.kind, status: 'APPROVED' },
          data: { status: 'SUPERSEDED' },
        });
        for (const [key, value] of Object.entries(aggregate.inputs))
          await tx.extractedField.create({
            data: {
              tenantId: c.tenantId,
              caseId: c.id,
              documentId: imp.documentId,
              key,
              value,
              source: `Import ${id}, ${(imp.mapping as any).sheet}, rows ${aggregate.sourceRows[key].join(',')}`,
              confidence: 1,
              method: 'approved-import/v2',
              status: 'APPROVED',
              approvedBy: req.actor.id,
              approvedAt: new Date(),
            },
          });
      }
      const result = await tx.financialImport.update({
        where: { id },
        data: {
          status: decision,
          approvedBy: req.actor.id,
          approvedAt: new Date(),
        },
      });
      await tx.icvCase.update({
        where: { id: c.id },
        data: { version: { increment: 1 }, validationVersion: null },
      });
      await audit(
        tx,
        req.actor,
        'import.reviewed',
        id,
        { decision, inputHash: hash(imp.rows) },
        c.id,
      );
      return result;
    });
  }
  @Patch('icv-cases/:id/profile') async profile(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    requireRole(req.actor, ['OWNER', 'PREPARER']);
    const data = z
      .object({
        hasEmployees: z.boolean(),
        hasSuppliers: z.boolean(),
        hasExports: z.boolean(),
        privateCompany: z.boolean(),
        certificationYear: z.number().int().min(2020).max(2100),
        establishedAt: z.iso.date().optional(),
      })
      .strict()
      .parse(body);
    return transaction(req.actor, async (tx) => {
      const c = await access(req.actor, id, tx);
      own(req.actor, c);
      writable(c);
      if (data.establishedAt)
        await tx.legalEntity.update({
          where: { id: c.entityId },
          data: { establishedAt: data.establishedAt },
        });
      const result = await tx.icvCase.update({
        where: { id },
        data: {
          profile: json({ ...(c.profile as any), ...data }),
          version: { increment: 1 },
          validationVersion: null,
        },
      });
      await audit(tx, req.actor, 'case.profile_updated', id, data, id);
      return result;
    });
  }
  @Patch('icv-cases/:id/requirements/:key') async requirement(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Param('key') key: string,
    @Body() body: unknown,
  ) {
    requireRole(req.actor, ['OWNER', 'REVIEWER']);
    const data = z
      .object({
        status: z.enum([
          'VALID',
          'EXPIRED',
          'INCONSISTENT',
          'NEEDS_HUMAN_REVIEW',
          'NOT_APPLICABLE',
          'WAIVED',
        ]),
        reason: z.string().trim().min(10).max(1000),
        documentId: z.uuid().optional(),
        expiresAt: z.iso.date().optional(),
      })
      .strict()
      .parse(body);
    return transaction(req.actor, async (tx) => {
      const c = await access(req.actor, id, tx);
      own(req.actor, c);
      writable(c);
      const r = checklist(c.entity.companyType, c.profile as any).find(
        (r) => r.key === key,
      );
      if (!r) throw new NotFoundException();
      if (data.status === 'NOT_APPLICABLE' && r.required)
        throw new ConflictException(
          'Required evidence needs an explicit authorised waiver',
        );
      if (data.status === 'WAIVED') requireRole(req.actor, ['OWNER']);
      if (
        ['VALID', 'EXPIRED', 'INCONSISTENT'].includes(data.status) &&
        !c.documents.some(
          (d) =>
            d.id === data.documentId &&
            d.requirementKey === key &&
            cleanDocument(d),
        )
      )
        throw new BadRequestException(
          'Select scanned evidence for this requirement',
        );
      const result = await tx.requirementReview.upsert({
        where: { caseId_key: { caseId: id, key } },
        create: {
          ...data,
          key,
          caseId: id,
          tenantId: c.tenantId,
          reviewedBy: req.actor.id,
        },
        update: { ...data, reviewedBy: req.actor.id },
      });
      await tx.icvCase.update({
        where: { id },
        data: { version: { increment: 1 }, validationVersion: null },
      });
      await audit(tx, req.actor, 'requirement.reviewed', result.id, data, id);
      return result;
    });
  }
}
