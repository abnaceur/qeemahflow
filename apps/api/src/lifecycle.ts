import {
  Controller,
  Get,
  Post,
  Patch,
  Req,
  Param,
  Body,
  UseGuards,
  ConflictException,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { z } from 'zod';
import Decimal from 'decimal.js';
import { hash, validateIcvInputs, icvInputKeys } from '@qeemah/rules';
import { AuthGuard, requireRole, type AuthRequest } from './auth';
import { access, own, writable, cleanDocument, assertActiveCB } from './access';
import { workflowInputs } from '@qeemah/contracts/src/workflows';
import { db, transaction, audit, json } from './database';
import {
  validateCase,
  activeFormula,
  approvedInputs,
  calculateDefinition,
  usableField,
} from './assurance';
@Controller('api/v1')
@UseGuards(AuthGuard)
export class LifecycleController {
  @Post('icv-cases/:id/eligibility-review') async eligibilityReview(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    requireRole(req.actor, ['CB_ADMIN', 'CB_REVIEWER']);
    const data = z
      .object({
        evidenceId: z.uuid(),
        reference: z.string().trim().min(20).max(2000),
        waiverKeys: z.array(z.string()).max(100),
        confirmed: z.literal(true),
      })
      .strict()
      .parse(body);
    const prior = await access(req.actor, id);
    return transaction(
      { ...req.actor, tenantId: prior.tenantId },
      async (tx) => {
        const c = await access(req.actor, id, tx);
        assertActiveCB(req.actor, c);
        writable(c);
        if (
          !c.documents.some(
            (d) =>
              d.id === data.evidenceId &&
              d.requirementKey === 'eligibility_review' &&
              cleanDocument(d),
          )
        )
          throw new ConflictException(
            'Company must upload the scanned practitioner eligibility matrix first',
          );
        if (
          data.waiverKeys.some(
            (key) =>
              !c.requirements.some(
                (r) => r.key === key && r.status === 'WAIVED',
              ),
          )
        )
          throw new BadRequestException(
            'Only existing waiver proposals can be approved',
          );
        try {
          validateIcvInputs(approvedInputs(c));
        } catch (e) {
          throw new BadRequestException((e as Error).message);
        }
        const review = {
          ...data,
          caseVersion: c.version,
          reviewedBy: req.actor.id,
          cbTenantId: req.actor.tenantId,
          reviewedAt: new Date().toISOString(),
          scope: [
            'procurement-and-manufacturing-eligibility',
            'employee-classification-and-headcount',
            'asset-location-and-net-book-value',
            'export-origin-and-reexports',
            'itti-and-sustainability',
            'cost-exclusions-and-reconciliation',
            'profile-and-exceptions',
          ],
        };
        await tx.icvCase.update({
          where: { id },
          data: {
            profile: json({ ...(c.profile as any), eligibilityReview: review }),
            validationVersion: null,
          },
        });
        await audit(
          tx,
          { ...req.actor, tenantId: c.tenantId },
          'eligibility.attested',
          id,
          review,
          id,
        );
        return review;
      },
    );
  }
  @Post('icv-cases/:id/submit-review') async submit(
    @Req() req: AuthRequest,
    @Param('id') id: string,
  ) {
    requireRole(req.actor, ['OWNER', 'PREPARER']);
    return transaction(req.actor, async (tx) => {
      const c = await access(req.actor, id, tx);
      own(req.actor, c);
      writable(c);
      if (c.fields.some((f) => f.status === 'PROPOSED'))
        throw new ConflictException(
          'Review all proposed material values first',
        );
      if (
        c.documents.some((d) =>
          ['PROCESSING', 'PROCESSING_FAILED', 'QUARANTINED'].includes(d.status),
        )
      )
        throw new ConflictException(
          'Resolve processing failures/quarantine before locking the evidence',
        );
      const findings = await validateCase(c, tx);
      const blockers = findings.filter(
        (f) => f.outcome === 'FAIL' && f.severity === 'BLOCKER',
      );
      const currentDocuments = new Map<string, string>();
      for (const d of c.documents)
        if (!currentDocuments.has(d.requirementKey))
          currentDocuments.set(d.requirementKey, d.id);
      const approved = c.fields.filter(
        (f) =>
          f.status === 'APPROVED' &&
          usableField(c, f) &&
          [...currentDocuments.values()].includes(f.documentId),
      );
      if (!approved.length)
        throw new ConflictException(
          'At least one approved sourced value is required',
        );
      const currentRun = c.calculations.find(
        (r) => r.caseVersion === c.version,
      );
      const classification =
        blockers.length || !currentRun
          ? 'PREPARATION_ONLY'
          : 'CERTIFICATION_READY';
      const payload = {
        classification,
        entity: c.entity,
        periodStart: c.periodStart,
        periodEnd: c.periodEnd,
        profile: c.profile,
        documents: c.documents
          .filter(cleanDocument)
          .map(
            ({ objectKey: _key, extraction: _extraction, job: _job, ...d }) =>
              d,
          ),
        fields: approved,
        imports: c.imports.filter((i) => i.status === 'APPROVED'),
        findings,
        requirementReviews: c.requirements,
        calculation: currentRun || null,
      };
      const snap = await tx.caseSnapshot.create({
        data: {
          tenantId: c.tenantId,
          caseId: id,
          caseVersion: c.version,
          hash: hash(payload),
          payload: json(payload),
          createdBy: req.actor.id,
        },
      });
      await tx.icvCase.update({
        where: { id },
        data: {
          status: 'COMPANY_REVIEW',
          lockedSnapshotId: snap.id,
          version: { increment: 1 },
          validation: json({
            findings,
            runAt: new Date().toISOString(),
            inputVersion: c.version,
          }),
          validationVersion: null,
        },
      });
      await audit(
        tx,
        req.actor,
        'case.review_requested',
        snap.id,
        { classification, hash: snap.hash },
        id,
      );
      return snap;
    });
  }
  @Post('snapshots/:id/decision') async decide(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const data = z
      .object({
        decision: z.enum(['APPROVE', 'RETURN', 'SIGN', 'CB_COMPLETE']),
        declaration: z.string().trim().min(20).max(2000),
      })
      .strict()
      .parse(body);
    const priorSnapshot = await db.caseSnapshot.findUnique({ where: { id } });
    if (!priorSnapshot) throw new NotFoundException();
    return transaction(
      { ...req.actor, tenantId: priorSnapshot.tenantId },
      async (tx) => {
        const snap = await tx.caseSnapshot.findUniqueOrThrow({ where: { id } });
        const c = await access(req.actor, snap.caseId, tx);
        if (req.actor.tenantId !== c.tenantId) assertActiveCB(req.actor, c);
        if (c.lockedSnapshotId !== id)
          throw new ConflictException(
            'This snapshot is not the current locked package',
          );
        const approvals = await tx.snapshotApproval.findMany({
          where: { snapshotId: id },
        });
        let role = '',
          stage = '',
          state = '';
        if (data.decision === 'RETURN') {
          if (req.actor.kind === 'COMPANY') {
            own(req.actor, c);
            requireRole(req.actor, ['OWNER', 'REVIEWER']);
          } else requireRole(req.actor, ['CB_ADMIN', 'CB_REVIEWER']);
          role = req.actor.role;
          stage = 'RETURNED';
          state = 'RETURNED';
        }
        if (data.decision === 'APPROVE') {
          own(req.actor, c);
          requireRole(req.actor, ['OWNER', 'REVIEWER']);
          if (snap.createdBy === req.actor.id)
            throw new ForbiddenException(
              'An independent reviewer must approve this snapshot',
            );
          if (snap.stage !== 'COMPANY_REVIEW')
            throw new ConflictException(
              'Snapshot is not awaiting company review',
            );
          role = 'COMPANY_REVIEWER';
          stage = 'AWAITING_SIGNATURE';
          state = 'COMPANY_REVIEW';
        }
        if (data.decision === 'SIGN') {
          own(req.actor, c);
          requireRole(req.actor, ['OWNER', 'SIGNATORY']);
          if (
            snap.stage !== 'AWAITING_SIGNATURE' ||
            !approvals.some(
              (a) =>
                a.role === 'COMPANY_REVIEWER' &&
                a.decision === 'APPROVE' &&
                a.actorId !== req.actor.id,
            )
          )
            throw new ConflictException(
              'A different company reviewer must approve before sign-off',
            );
          role = 'COMPANY_SIGNATORY';
          stage = 'COMPANY_SIGNED';
          state = 'READY_TO_SHARE';
        }
        if (data.decision === 'CB_COMPLETE') {
          requireRole(req.actor, ['CB_ADMIN', 'CB_REVIEWER']);
          if (
            !c.engagements.some(
              (e) =>
                e.cbTenantId === req.actor.tenantId &&
                e.status === 'ACTIVE' &&
                (!e.reviewerId ||
                  e.reviewerId === req.actor.id ||
                  req.actor.role === 'CB_ADMIN'),
            )
          )
            throw new ForbiddenException(
              'Accepted and assigned engagement required',
            );
          if (
            snap.stage !== 'COMPANY_SIGNED' ||
            c.queries.some((q) => q.status !== 'RESOLVED')
          )
            throw new ConflictException(
              'Company sign-off and resolved queries required',
            );
          role = 'CB_REVIEWER';
          stage = 'CB_REVIEWED';
          state =
            (snap.payload as any).classification === 'CERTIFICATION_READY'
              ? 'READY_FOR_OFFICIAL_PLATFORM'
              : 'CB_REVIEW';
        }
        await tx.snapshotApproval.create({
          data: {
            snapshotId: id,
            actorId: req.actor.id,
            role,
            decision: data.decision,
            declaration: data.declaration,
          },
        });
        await tx.caseSnapshot.update({ where: { id }, data: { stage } });
        await tx.icvCase.update({
          where: { id: c.id },
          data: {
            status: state,
            lockedSnapshotId: data.decision === 'RETURN' ? null : id,
            version: { increment: 1 },
          },
        });
        await audit(
          tx,
          { ...req.actor, tenantId: c.tenantId },
          'snapshot.' + data.decision.toLowerCase(),
          id,
          {
            hash: snap.hash,
            classification: (snap.payload as any).classification,
            declaration: data.declaration,
          },
          c.id,
        );
        return { stage, state };
      },
    );
  }
  @Patch('engagements/:id/assignment') async assignment(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    requireRole(req.actor, ['CB_ADMIN']);
    const { reviewerId } = z.object({ reviewerId: z.uuid() }).parse(body);
    const engagement = await db.engagement.findFirst({
      where: {
        id,
        cbTenantId: req.actor.tenantId,
        status: 'ACTIVE',
        expiresAt: { gt: new Date() },
      },
    });
    if (!engagement) throw new NotFoundException();
    const member = await db.membership.findFirst({
      where: {
        id: reviewerId,
        tenantId: req.actor.tenantId,
        active: true,
        role: { in: ['CB_ADMIN', 'CB_REVIEWER'] },
      },
    });
    if (!member)
      throw new BadRequestException('Reviewer must belong to this CB');
    return transaction(
      { ...req.actor, tenantId: engagement.tenantId },
      async (tx) => {
        await access(req.actor, engagement.caseId, tx);
        await tx.engagement.update({ where: { id }, data: { reviewerId } });
        await audit(
          tx,
          { ...req.actor, tenantId: engagement.tenantId },
          'engagement.assigned',
          id,
          { reviewerId },
          engagement.caseId,
        );
        return { ok: true };
      },
    );
  }
  @Post('certificates/:id/verify') async verify(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    requireRole(req.actor, ['CB_ADMIN', 'CB_REVIEWER']);
    const { reference, evidenceId, verificationUrl } =
      workflowInputs.CertificateVerification.parse(body);
    const cert = await db.certificate.findUnique({ where: { id } });
    if (!cert) throw new NotFoundException();
    return transaction(
      { ...req.actor, tenantId: cert.tenantId },
      async (tx) => {
        const c = await access(req.actor, cert.caseId, tx);
        assertActiveCB(req.actor, c);
        const issuer = await tx.tenant.findUniqueOrThrow({
          where: { id: req.actor.tenantId },
        });
        const normalize = (name: string) =>
          name.trim().toLowerCase().replace(/\s+/g, ' ');
        if (
          ![issuer.name, issuer.directoryBodyName]
            .filter(Boolean)
            .some((name) => normalize(name!) === normalize(cert.issuer))
        )
          throw new ConflictException(
            'Only the named issuing CB may verify this certificate',
          );
        const currentCert = c.certificates.find((item) => item.id === id)!;
        if (currentCert.lifecycleStatus !== 'PENDING')
          throw new ConflictException(
            'Only pending certificates may be verified',
          );
        const current = c.certificates.find(
          (item) => item.lifecycleStatus === 'CURRENT',
        );
        if (current && current.origin !== currentCert.origin)
          throw new ConflictException(
            'Vault imports cannot replace workflow certificates, or vice versa',
          );
        if (
          (current && currentCert.replacesId !== current.id) ||
          (!current && currentCert.replacesId)
        )
          throw new ConflictException(
            'Select the current certificate being replaced',
          );
        if (current && currentCert.issueDate < current.issueDate)
          throw new ConflictException(
            'A replacement cannot predate the current certificate',
          );
        const proof = c.documents.find(
          (d) =>
            d.id === evidenceId &&
            d.requirementKey === 'certificate_verification' &&
            cleanDocument(d),
        );
        if (!proof || proof.id === cert.documentId)
          throw new ConflictException(
            'Separate scanned issuance-verification evidence is required',
          );
        const snapshot = c.snapshots.find((s) => s.id === c.lockedSnapshotId);
        if (
          currentCert.origin === 'WORKFLOW' &&
          (!snapshot ||
            (snapshot.payload as any).classification !==
              'CERTIFICATION_READY' ||
            snapshot.stage !== 'CB_REVIEWED' ||
            !snapshot.approvals.some((a) => a.decision === 'SIGN') ||
            c.queries.some((q) => q.status !== 'RESOLVED') ||
            !['SUBMITTED', 'UNDER_REVIEW'].includes(
              (c.profile as any).officialProcess?.stage,
            ))
        )
          throw new ConflictException(
            'Complete certification-ready review, signature, queries and external submission tracking first',
          );
        if (
          !c.documents.some((d) => d.id === cert.documentId && cleanDocument(d))
        )
          throw new ConflictException(
            'Issued certificate evidence is unavailable',
          );
        if (current)
          await tx.certificate.update({
            where: { id: current.id },
            data: { lifecycleStatus: 'SUPERSEDED' },
          });
        await tx.certificate.update({
          where: { id },
          data: {
            verification: 'CB_CONFIRMED_EXTERNAL_ISSUANCE',
            verifiedBy: req.actor.id,
            verificationReference: reference,
            verificationEvidenceId: evidenceId,
            verificationUrl,
            verifiedAt: new Date(),
            lifecycleStatus: 'CURRENT',
          },
        });
        const status =
          cert.expiryDate < new Date().toISOString().slice(0, 10)
            ? 'EXPIRED'
            : 'CERTIFIED';
        // An imported external certificate is verified in the vault, not proof
        // that this application's review/signature workflow was completed.
        if (currentCert.origin === 'WORKFLOW')
          await tx.icvCase.update({
            where: { id: c.id },
            data: { status, version: { increment: 1 } },
          });
        await audit(
          tx,
          { ...req.actor, tenantId: c.tenantId },
          'certificate.external_issuance_confirmed',
          id,
          {
            reference,
            status,
            origin: currentCert.origin,
            evidenceId,
            verificationUrl,
            replacedId: current?.id,
          },
          c.id,
        );
        return {
          status: currentCert.origin === 'WORKFLOW' ? status : c.status,
          verification: 'CB_CONFIRMED_EXTERNAL_ISSUANCE',
        };
      },
    );
  }
  @Post('certificates/:id/revoke') async revokeCertificate(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    requireRole(req.actor, ['CB_ADMIN', 'CB_REVIEWER']);
    const { reason } = z
      .object({ reason: z.string().trim().min(20).max(2000) })
      .strict()
      .parse(body);
    const cert = await db.certificate.findUnique({ where: { id } });
    if (!cert) throw new NotFoundException();
    const actor = { ...req.actor, tenantId: cert.tenantId };
    return transaction(actor, async (tx) => {
      const c = await access(req.actor, cert.caseId, tx);
      assertActiveCB(req.actor, c);
      const current = c.certificates.find((item) => item.id === id)!;
      if (current.lifecycleStatus === 'REVOKED')
        throw new ConflictException('Certificate already revoked');
      await tx.certificate.update({
        where: { id },
        data: { lifecycleStatus: 'REVOKED', revokedReason: reason },
      });
      if (
        current.lifecycleStatus === 'CURRENT' &&
        ['CERTIFIED', 'EXPIRED'].includes(c.status)
      )
        await tx.icvCase.update({
          where: { id: c.id },
          data: {
            status: 'OFFICIAL_PROCESS_IN_PROGRESS',
            version: { increment: 1 },
            validationVersion: null,
          },
        });
      await audit(tx, actor, 'certificate.revoked', id, { reason }, c.id);
      return { ok: true };
    });
  }
  @Patch('icv-cases/:id/official-status') async official(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    requireRole(req.actor, ['OWNER', 'SIGNATORY', 'CB_ADMIN', 'CB_REVIEWER']);
    const data = z
      .object({
        stage: z.enum([
          'BIDDING',
          'QUOTATIONS_RECEIVED',
          'ENGAGED',
          'SUBMITTED',
          'UNDER_REVIEW',
        ]),
        reference: z.string().min(3).max(500),
      })
      .parse(body);
    const prior = await access(req.actor, id);
    return transaction(
      { ...req.actor, tenantId: prior.tenantId },
      async (tx) => {
        const c = await access(req.actor, id, tx);
        await tx.icvCase.update({
          where: { id },
          data: {
            profile: json({
              ...(c.profile as any),
              officialProcess: {
                ...data,
                enteredBy: req.actor.id,
                at: new Date().toISOString(),
              },
            }),
          },
        });
        await audit(
          tx,
          { ...req.actor, tenantId: c.tenantId },
          'official_status.recorded',
          id,
          data,
          id,
        );
        return data;
      },
    );
  }
  @Patch('icv-cases/:id/legal-hold') async hold(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    requireRole(req.actor, ['OWNER']);
    const data = z
      .object({
        hold: z.boolean(),
        reason: z.string().trim().min(10).max(1000),
      })
      .parse(body);
    return transaction(req.actor, async (tx) => {
      const c = await access(req.actor, id, tx);
      own(req.actor, c);
      await tx.icvCase.update({
        where: { id },
        data: { legalHold: data.hold, holdReason: data.reason },
      });
      await audit(tx, req.actor, 'case.legal_hold', id, data, id);
      return data;
    });
  }
  @Post('icv-cases/:id/deletion-requests') async deletion(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    requireRole(req.actor, ['OWNER']);
    const { reason } = z
      .object({ reason: z.string().trim().min(10).max(1000) })
      .parse(body);
    return transaction(req.actor, async (tx) => {
      const c = await access(req.actor, id, tx);
      own(req.actor, c);
      if (c.legalHold)
        throw new ConflictException('Legal hold prevents deletion');
      if (!['WITHDRAWN', 'EXPIRED'].includes(c.status))
        throw new ConflictException(
          'Withdraw or expire the case before requesting deletion',
        );
      const tenant = await tx.tenant.findUniqueOrThrow({
        where: { id: c.tenantId },
      });
      const executeAfter = new Date(
        Math.max(
          Date.now() + 86400000,
          c.updatedAt.getTime() + tenant.retentionDays * 86400000,
        ),
      );
      const result = await tx.deletionRequest.create({
        data: {
          tenantId: c.tenantId,
          caseId: id,
          requestedBy: req.actor.id,
          reason,
          executeAfter,
        },
      });
      await audit(
        tx,
        req.actor,
        'deletion.requested',
        result.id,
        { executeAfter, reason },
        id,
      );
      return result;
    });
  }
  @Get('deletion-requests') deletions(@Req() req: AuthRequest) {
    requireRole(req.actor, ['OWNER']);
    return db.deletionRequest.findMany({
      where: { tenantId: req.actor.tenantId },
      orderBy: { createdAt: 'desc' },
    });
  }
  @Patch('deletion-requests/:id/cancel') async cancel(
    @Req() req: AuthRequest,
    @Param('id') id: string,
  ) {
    requireRole(req.actor, ['OWNER']);
    return transaction(req.actor, async (tx) => {
      const result = await tx.deletionRequest.updateMany({
        where: { id, tenantId: req.actor.tenantId, status: 'PENDING' },
        data: { status: 'CANCELLED' },
      });
      if (!result.count) throw new NotFoundException();
      await audit(tx, req.actor, 'deletion.cancelled', id);
      return { ok: true };
    });
  }
  @Post('icv-cases/:id/withdraw') async withdraw(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    requireRole(req.actor, ['OWNER']);
    const { reason } = z
      .object({ reason: z.string().trim().min(10).max(500) })
      .parse(body);
    return transaction(req.actor, async (tx) => {
      const c = await access(req.actor, id, tx);
      own(req.actor, c);
      if (c.status === 'CERTIFIED')
        throw new ConflictException(
          'Issued certificates cannot be withdrawn here',
        );
      await tx.icvCase.update({
        where: { id },
        data: {
          status: 'WITHDRAWN',
          lockedSnapshotId: null,
          version: { increment: 1 },
        },
      });
      await tx.engagement.updateMany({
        where: { caseId: id },
        data: { status: 'REVOKED' },
      });
      await audit(tx, req.actor, 'case.withdrawn', id, { reason }, id);
      return { ok: true };
    });
  }
  @Post('icv-cases/:id/calculate') async calculate(
    @Req() req: AuthRequest,
    @Param('id') id: string,
  ) {
    requireRole(req.actor, ['OWNER', 'PREPARER', 'REVIEWER']);
    return transaction(req.actor, async (tx) => {
      const c = await access(req.actor, id, tx);
      own(req.actor, c);
      writable(c);
      const resource = await activeFormula(
        tx,
        c.entity.companyType,
        c.periodEnd,
      );
      if (!resource)
        throw new ConflictException(
          'No practitioner-reviewed rule set is active',
        );
      if (resource.effectiveFrom > c.periodEnd)
        throw new ConflictException(
          'Rule version is not effective for this period',
        );
      const findings = await validateCase(c, tx);
      if (
        findings.some((f) => f.severity === 'BLOCKER' && f.outcome === 'FAIL')
      )
        throw new ConflictException(
          'Resolve blocking validations before calculation',
        );
      const inputs = approvedInputs(c);
      if ((resource.metadata as any).companyType) {
        try {
          validateIcvInputs(inputs);
        } catch (e) {
          throw new BadRequestException((e as Error).message);
        }
      }
      const result = calculateDefinition(resource.metadata as any, inputs);
      const run = await tx.calculationRun.create({
        data: {
          tenantId: c.tenantId,
          caseId: id,
          resourceId: resource.id,
          caseVersion: c.version,
          inputHash: hash(inputs),
          inputs: json(inputs),
          result: json(result),
          createdBy: req.actor.id,
        },
      });
      await audit(
        tx,
        req.actor,
        'calculation.completed',
        run.id,
        { inputHash: run.inputHash, resourceId: resource.id },
        id,
      );
      return {
        ...run,
        label: 'Estimated ICV score — not an official certificate score',
      };
    });
  }
  @Post('scenarios/:id/calculate') async simulate(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    requireRole(req.actor, ['OWNER', 'PREPARER']);
    const { changes } = z
      .object({
        changes: z.record(
          z.string(),
          z.string().regex(/^\d{1,15}(\.\d{1,4})?$/),
        ),
      })
      .parse(body);
    const scenario = await db.scenario.findFirst({
      where: { id, tenantId: req.actor.tenantId },
    });
    if (!scenario) throw new NotFoundException();
    return transaction(req.actor, async (tx) => {
      const c = await access(req.actor, scenario.caseId, tx);
      own(req.actor, c);
      const baseline = c.calculations[0];
      if (!baseline || baseline.caseVersion !== c.version)
        throw new ConflictException(
          'A verified baseline calculation is required',
        );
      const resource = await tx.regulatoryResource.findUniqueOrThrow({
        where: { id: baseline.resourceId },
      });
      if (!['ACTIVE', 'SUPERSEDED'].includes(resource.status))
        throw new ConflictException('Baseline rules are no longer active');
      for (const key of Object.keys(changes))
        if (
          !(key in (baseline.inputs as any)) ||
          ((resource.metadata as any).companyType &&
            !(icvInputKeys as readonly string[]).includes(key))
        )
          throw new BadRequestException(
            'Only existing formula inputs can be varied',
          );
      const inputs = {
        ...(baseline.inputs as any),
        ...changes,
      };
      if ((resource.metadata as any).companyType) {
        try {
          validateIcvInputs(inputs);
        } catch (e) {
          throw new BadRequestException((e as Error).message);
        }
      }
      const result = calculateDefinition(resource.metadata as any, inputs);
      const delta = new Decimal(result.score)
        .minus((baseline.result as any).score)
        .toFixed((resource.metadata as any).rounding);
      await tx.scenario.update({
        where: { id },
        data: {
          assumptions: json({
            ...(scenario.assumptions as any),
            changes,
            baselineRunId: baseline.id,
            result,
            delta,
            source: resource.url,
          }),
        },
      });
      await audit(
        tx,
        req.actor,
        'scenario.calculated',
        id,
        { baselineRunId: baseline.id, delta },
        c.id,
      );
      return {
        baseline: (baseline.result as any).score,
        simulated: result.score,
        delta,
        components: result.components,
        ruleSource: resource.url,
      };
    });
  }
}
