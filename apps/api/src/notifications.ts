import {
  Controller,
  Get,
  Post,
  Patch,
  Req,
  Param,
  Query,
  Body,
  UseGuards,
  NotFoundException,
} from '@nestjs/common';
import { z } from 'zod';
import nodemailer from 'nodemailer';
import { db, transaction, audit, json } from './database';
import { AuthGuard, type AuthRequest } from './auth';
import type { Actor } from '@qeemah/contracts';
import { deleteObject } from './storage';
const system = (tenantId: string): Actor => ({
  id: 'system-lifecycle',
  name: 'Lifecycle worker',
  tenantId,
  tenantName: '',
  role: 'PLATFORM_ADMIN',
  kind: 'SYSTEM',
  requestId: crypto.randomUUID(),
});
let ticking = false;
export async function processLifecycle() {
  if (ticking) return;
  ticking = true;
  try {
    const pending = await db.outboxEvent.findMany({
      where: { deliveredAt: null },
      orderBy: { createdAt: 'asc' },
      take: 50,
    });
    for (const event of pending) {
      await db.$transaction(async (tx) => {
        await tx.notification.upsert({
          where: { eventId: event.id },
          create: {
            eventId: event.id,
            tenantId: event.tenantId,
            kind: event.topic,
            en:
              'Workspace update: ' +
              event.topic.replaceAll('.', ' ').replaceAll('_', ' '),
            ar: 'تحديث في مساحة العمل: ' + event.topic,
            target: (event.payload as any).caseId || null,
          },
          update: {},
        });
        await tx.outboxEvent.update({
          where: { id: event.id },
          data: { deliveredAt: new Date() },
        });
      });
    }
    const today = new Date().toISOString().slice(0, 10);
    const certificates = await db.certificate.findMany({
      where: {
        verification: 'CB_CONFIRMED_EXTERNAL_ISSUANCE',
        lifecycleStatus: 'CURRENT',
      },
    });
    for (const cert of certificates) {
      const days = Math.ceil(
        (new Date(cert.expiryDate).getTime() - Date.now()) / 86400000,
      );
      for (const threshold of [90, 30, 7, 0])
        if (days <= threshold && days >= threshold - 1) {
          await db.notification.upsert({
            where: { eventId: `expiry:${cert.id}:${threshold}` },
            create: {
              tenantId: cert.tenantId,
              eventId: `expiry:${cert.id}:${threshold}`,
              kind: 'certificate.expiring',
              en: threshold
                ? 'An official certificate is approaching expiry.'
                : 'An official certificate has expired.',
              ar: threshold
                ? 'اقترب انتهاء صلاحية شهادة رسمية.'
                : 'انتهت صلاحية شهادة رسمية.',
              target: cert.caseId,
            },
            update: {},
          });
        }
      if (cert.expiryDate < today) {
        const actor = system(cert.tenantId);
        await transaction(actor, async (tx) => {
          const current = await tx.certificate.findUnique({
            where: { id: cert.id },
          });
          if (
            current?.lifecycleStatus !== 'CURRENT' ||
            current.expiryDate >= today
          )
            return;
          const changed = await tx.icvCase.updateMany({
            where: { id: cert.caseId, status: 'CERTIFIED' },
            data: { status: 'EXPIRED', version: { increment: 1 } },
          });
          if (changed.count)
            await audit(
              tx,
              actor,
              'certificate.expired',
              cert.id,
              {},
              cert.caseId,
            );
        });
      }
    }
    const deletions = await db.deletionRequest.findMany({
      where: { status: 'PENDING', executeAfter: { lte: new Date() } },
      take: 2,
    });
    for (const d of deletions) {
      const actor = system(d.tenantId);
      await transaction(actor, async (tx) => {
        const c = await tx.icvCase.findUnique({
          where: { id: d.caseId },
          include: { documents: true },
        });
        if (!c || c.legalHold || !['WITHDRAWN', 'EXPIRED'].includes(c.status))
          return;
        for (const doc of c.documents) {
          await deleteObject(doc.objectKey);
          await tx.document.update({
            where: { id: doc.id },
            data: {
              status: 'DELETED',
              name: '[retained evidence hash]',
              deletedAt: new Date(),
              extraction: json({ deleted: true }),
            },
          });
        }
        await tx.snapshotApproval.deleteMany({
          where: { snapshot: { caseId: c.id } },
        });
        await tx.caseSnapshot.deleteMany({ where: { caseId: c.id } });
        await tx.calculationRun.deleteMany({ where: { caseId: c.id } });
        await tx.aiReview.deleteMany({ where: { caseId: c.id } });
        await tx.scenario.deleteMany({ where: { caseId: c.id } });
        await tx.requirementReview.deleteMany({ where: { caseId: c.id } });
        await tx.extractedField.deleteMany({ where: { caseId: c.id } });
        await tx.financialImport.deleteMany({ where: { caseId: c.id } });
        await tx.reviewQuery.updateMany({
          where: { caseId: c.id },
          data: { body: '[deleted under retention policy]', responses: [] },
        });
        await tx.icvCase.update({
          where: { id: c.id },
          data: {
            deletedAt: new Date(),
            profile: { deleted: true },
            validation: { deleted: true },
            lockedSnapshotId: null,
          },
        });
        await tx.engagement.updateMany({
          where: { caseId: c.id },
          data: { status: 'REVOKED' },
        });
        await tx.deletionRequest.update({
          where: { id: d.id },
          data: { status: 'COMPLETED', completedAt: new Date() },
        });
        await audit(tx, actor, 'case.deleted', c.id, { requestId: d.id }, c.id);
      });
    }
    await db.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    await db.authChallenge.deleteMany({
      where: { expiresAt: { lt: new Date() } },
    });
    await db.invitation.updateMany({
      where: { status: 'PENDING', expiresAt: { lt: new Date() } },
      data: { status: 'EXPIRED' },
    });
  } finally {
    ticking = false;
  }
}
@Controller('api/v1')
@UseGuards(AuthGuard)
export class NotificationController {
  @Get('notifications') async list(
    @Req() req: AuthRequest,
    @Query('cursor') cursor?: string,
  ) {
    const cursorId = cursor ? z.uuid().parse(cursor) : undefined;
    const rows = await db.notification.findMany({
      where: {
        tenantId: req.actor.tenantId,
        OR: [{ membershipId: null }, { membershipId: req.actor.id }],
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 50,
      ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
    });
    return rows.map(({ readBy, ...n }) => ({
      ...n,
      readAt: (readBy as any)[req.actor.id] || null,
    }));
  }
  @Patch('notifications/:id/read') async read(
    @Req() req: AuthRequest,
    @Param('id') id: string,
  ) {
    return transaction(req.actor, async (tx) => {
      const n = await tx.notification.findFirst({
        where: {
          id,
          tenantId: req.actor.tenantId,
          OR: [{ membershipId: null }, { membershipId: req.actor.id }],
        },
      });
      if (!n) throw new NotFoundException();
      await tx.notification.update({
        where: { id },
        data: {
          readBy: json({
            ...(n.readBy as any),
            [req.actor.id]: new Date().toISOString(),
          }),
        },
      });
      return { ok: true };
    });
  }
  @Get('notification-preferences') async preferences(@Req() req: AuthRequest) {
    const member = await db.membership.findUniqueOrThrow({
      where: { id: req.actor.id },
    });
    return {
      emailEnabled: true,
      locale: 'en',
      ...(member.notificationPreferences as any),
    };
  }
  @Patch('notification-preferences') async preferencesUpdate(
    @Req() req: AuthRequest,
    @Body() body: unknown,
  ) {
    const data = z
      .object({ emailEnabled: z.boolean(), locale: z.enum(['en', 'ar']) })
      .strict()
      .parse(body);
    return transaction(req.actor, async (tx) => {
      await tx.membership.update({
        where: { id: req.actor.id },
        data: { notificationPreferences: data },
      });
      await audit(
        tx,
        req.actor,
        'notification.preferences_updated',
        req.actor.id,
        data,
      );
      return data;
    });
  }
  @Post('notifications/email-digest') async digest(@Req() req: AuthRequest) {
    const member = await db.membership.findUniqueOrThrow({
      where: { id: req.actor.id },
    });
    if (!member.email)
      throw new NotFoundException('Verified email is required for delivery');
    const host = process.env.SMTP_HOST || 'mailpit';
    if (
      !['mailpit', 'localhost', '127.0.0.1'].includes(host) &&
      process.env.ENABLE_OUTBOUND_EMAIL !== 'true'
    )
      throw new NotFoundException('External delivery is not enabled');
    if ((member.notificationPreferences as any).emailEnabled === false)
      throw new NotFoundException(
        'Email notifications are disabled in your preferences',
      );
    const notifications = await db.notification.findMany({
      where: {
        tenantId: req.actor.tenantId,
        OR: [{ membershipId: null }, { membershipId: req.actor.id }],
      },
    });
    const unread = notifications.filter(
      (n) => !(n.readBy as any)[req.actor.id],
    ).length;
    const transport = nodemailer.createTransport({
      host,
      port: Number(process.env.SMTP_PORT || 1025),
      secure: false,
    });
    await transport.sendMail({
      from: 'QeemahFlow <notifications@qeemahflow.test>',
      to: member.email,
      subject: 'QeemahFlow workspace updates',
      text: `You have ${unread} workspace updates. Sign in to review them.\nلديك تحديثات في مساحة العمل. سجل الدخول لمراجعتها.\n${process.env.WEB_ORIGIN}`,
    });
    await transaction(req.actor, (tx) =>
      audit(tx, req.actor, 'notification.digest_requested', member.id, {}),
    );
    return { ok: true };
  }
}
