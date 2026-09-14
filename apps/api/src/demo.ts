import {
  Controller,
  Get,
  Post,
  Req,
  Param,
  Body,
  UseGuards,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { z } from 'zod';
import {
  nationalDraft,
  calculateDefinition,
  hash,
  validateIcvInputs,
} from '@qeemah/rules';
import { AuthGuard, requireRole, type AuthRequest } from './auth';
import { access, cleanDocument } from './access';
import { approvedInputs } from './assurance';
import { audit, db, transaction } from './database';

export function assertDemo() {
  if (
    process.env.DEMO_MODE !== 'true' ||
    process.env.DEPLOYMENT_ENV === 'production'
  )
    throw new ForbiddenException(
      'This feature is restricted to the synthetic demo environment',
    );
}
export function assertDemoCB(
  req: AuthRequest,
  c: Awaited<ReturnType<typeof access>>,
) {
  assertDemo();
  requireRole(req.actor, ['CB_ADMIN', 'CB_REVIEWER']);
  if (
    !c.engagements.some(
      (e) =>
        e.cbTenantId === req.actor.tenantId &&
        e.status === 'ACTIVE' &&
        e.expiresAt > new Date() &&
        (!e.reviewerId ||
          e.reviewerId === req.actor.id ||
          req.actor.role === 'CB_ADMIN'),
    )
  )
    throw new ForbiddenException(
      'An active, assigned CB engagement is required',
    );
}
export const demoInputKeys = [
  'cost.weighted',
  'cost.base',
  'emirati.cost',
  'emirati.count',
  'expat.cost',
  'expat.count',
  'assets.uae',
  'assets.total',
  'assets.previous_uae',
  'revenue.export',
  'revenue.total',
  'company.within_uae',
  'technology.itti',
  'sustainability.certification',
  'sustainability.policies',
];
export function demoInputs(values: Record<string, string>) {
  try {
    return validateIcvInputs(values);
  } catch (error) {
    throw new BadRequestException((error as Error).message);
  }
}

// Demo results live ONLY in explicitly named audit events: never CalculationRun,
// Certificate, official status, regulatory approvals, or an external submission.
@Controller('api/v1')
@UseGuards(AuthGuard)
export class DemoController {
  @Get('icv-cases/:id/demo') async state(
    @Req() req: AuthRequest,
    @Param('id') id: string,
  ) {
    assertDemo();
    const c = await access(req.actor, id);
    if (req.actor.tenantId !== c.tenantId) assertDemoCB(req, c);
    const events = await db.auditEvent.findMany({
      where: {
        caseId: id,
        action: {
          in: [
            'demo.estimated',
            'demo.cb-submitted',
            'demo.certificate-uploaded',
          ],
        },
      },
      orderBy: { sequence: 'desc' },
      take: 100,
    });
    const last = (action: string) =>
      events.find((e) => e.action === action)?.payload ?? null;
    const estimate = last('demo.estimated') as any;
    return {
      estimate,
      stale: estimate
        ? estimate.inputHash !==
          hash(demoInputKeys.map((k) => [k, approvedInputs(c)[k] ?? null]))
        : false,
      submission: last('demo.cb-submitted'),
      certificate: last('demo.certificate-uploaded'),
      label: 'SIMULATION — no MoIAT connection or official issuance',
    };
  }
  @Post('icv-cases/:id/demo-estimate') async estimate(
    @Req() req: AuthRequest,
    @Param('id') id: string,
  ) {
    assertDemo();
    requireRole(req.actor, [
      'OWNER',
      'PREPARER',
      'REVIEWER',
      'CB_ADMIN',
      'CB_REVIEWER',
    ]);
    return transaction(req.actor, async (tx) => {
      const c = await access(req.actor, id, tx);
      if (req.actor.tenantId !== c.tenantId) assertDemoCB(req, c);
      const inputs = demoInputs(approvedInputs(c));
      const definition = nationalDraft(
        z
          .enum(['GOODS_MANUFACTURER', 'SERVICE_PROVIDER'])
          .parse(c.entity.companyType),
      );
      const result = {
        ...calculateDefinition(definition, inputs),
        inputs,
        inputHash: hash(demoInputKeys.map((k) => [k, inputs[k]])),
        workbookHash: definition.workbookHash,
        companyType: c.entity.companyType,
        caseVersion: c.version,
        createdAt: new Date().toISOString(),
        label:
          'DEMO ESTIMATE — unreviewed workbook translation; not an official score',
      };
      await audit(
        tx,
        { ...req.actor, tenantId: c.tenantId },
        'demo.estimated',
        id,
        result,
        id,
      );
      return result;
    });
  }
  @Post('icv-cases/:id/demo-submit') async submit(
    @Req() req: AuthRequest,
    @Param('id') id: string,
  ) {
    return transaction(req.actor, async (tx) => {
      const c = await access(req.actor, id, tx);
      assertDemoCB(req, c);
      if (!c.lockedSnapshotId)
        throw new ConflictException('Lock and sign the evidence package first');
      const snapshot = c.snapshots.find((s) => s.id === c.lockedSnapshotId);
      if (
        !snapshot?.approvals.some((a) => a.decision === 'SIGN') ||
        !snapshot.approvals.some((a) => a.decision === 'APPROVE')
      )
        throw new ConflictException(
          'Independent review and sign-off are required',
        );
      if (c.queries.some((q) => q.status !== 'RESOLVED'))
        throw new ConflictException('Resolve CB queries first');
      const inputs = demoInputs(approvedInputs(c));
      const result = {
        ...calculateDefinition(
          nationalDraft(
            z
              .enum(['GOODS_MANUFACTURER', 'SERVICE_PROVIDER'])
              .parse(c.entity.companyType),
          ),
          inputs,
        ),
        inputHash: hash(demoInputKeys.map((k) => [k, inputs[k]])),
        snapshotId: c.lockedSnapshotId,
        reference: `DEMO-${id.slice(0, 8)}`,
        createdAt: new Date().toISOString(),
        label: 'SIMULATED CB RESULT — no external request was sent',
      };
      await audit(
        tx,
        { ...req.actor, tenantId: c.tenantId },
        'demo.cb-submitted',
        id,
        result,
        id,
      );
      return result;
    });
  }
  @Post('icv-cases/:id/demo-certificate') async certificate(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const { documentId } = z.object({ documentId: z.uuid() }).parse(body);
    return transaction(req.actor, async (tx) => {
      const c = await access(req.actor, id, tx);
      assertDemoCB(req, c);
      const document = c.documents.find(
        (d) =>
          d.id === documentId &&
          d.requirementKey === 'sample_certificate' &&
          cleanDocument(d),
      );
      if (!document)
        throw new BadRequestException(
          'Upload a sample certificate and wait for malware scanning',
        );
      const event = await tx.auditEvent.findFirst({
        where: { caseId: id, action: 'demo.cb-submitted' },
        orderBy: { sequence: 'desc' },
      });
      if (!event)
        throw new ConflictException('Submit the simulated CB assessment first');
      const submission = event.payload as any;
      if (
        submission.inputHash !==
        hash(demoInputKeys.map((k) => [k, demoInputs(approvedInputs(c))[k]]))
      )
        throw new ConflictException('Assessment inputs changed; submit again');
      const result = {
        documentId,
        number: submission.reference,
        score: submission.score,
        uploadedBy: req.actor.name,
        createdAt: new Date().toISOString(),
        label: 'SAMPLE CERTIFICATE — FICTIONAL / NOT VALID FOR PROCUREMENT',
      };
      await audit(
        tx,
        { ...req.actor, tenantId: c.tenantId },
        'demo.certificate-uploaded',
        id,
        result,
        id,
      );
      return result;
    });
  }
}
