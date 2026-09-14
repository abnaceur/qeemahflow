import {
  NotFoundException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';
import { z } from 'zod';
import type { Actor } from '@qeemah/contracts';
import { checklist } from '@qeemah/rules';
import { db, type Tx } from './database';
export const caseInclude = {
  entity: true,
  imports: true,
  snapshots: {
    include: { approvals: true },
    orderBy: { createdAt: 'desc' as const },
  },
  calculations: { orderBy: { createdAt: 'desc' as const } },
  requirements: true,
  documents: {
    orderBy: { createdAt: 'desc' as const },
    include: { job: true },
  },
  fields: { orderBy: { createdAt: 'asc' as const } },
  engagements: true,
  queries: { orderBy: { createdAt: 'desc' as const } },
  scenarios: true,
  certificates: true,
};
export async function access(actor: Actor, id: string, tx: Tx = db) {
  if (!z.uuid().safeParse(id).success) throw new NotFoundException();
  const c = await tx.icvCase.findFirst({
    where: {
      id,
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
  });
  if (!c) throw new NotFoundException('Case not found');
  return c;
}
export function own(actor: Actor, c: { tenantId: string }) {
  if (actor.tenantId !== c.tenantId)
    throw new ForbiddenException('Company authorisation is required');
}
export function assertActiveCB(actor: Actor, c: Awaited<ReturnType<typeof access>>) {
  if (!['CB_ADMIN', 'CB_REVIEWER'].includes(actor.role) || c.status === 'WITHDRAWN' || !c.engagements.some(e => e.cbTenantId === actor.tenantId && e.status === 'ACTIVE' && e.expiresAt > new Date() && (!e.reviewerId || e.reviewerId === actor.id || actor.role === 'CB_ADMIN'))) throw new ForbiddenException('An active assigned CB engagement is required');
}
export function writable(c: {
  status: string;
  lockedSnapshotId?: string | null;
}) {
  if (
    c.lockedSnapshotId ||
    [
      'CERTIFIED',
      'WITHDRAWN',
      'EXPIRED',
      'READY_FOR_OFFICIAL_PLATFORM',
      'OFFICIAL_PROCESS_IN_PROGRESS',
    ].includes(c.status)
  )
    throw new ConflictException('This case is locked');
}
export function cleanDocument(d: { status: string; deletedAt?: Date | null }) {
  return (
    !d.deletedAt &&
    ['UPLOADED', 'VALID', 'NEEDS_HUMAN_REVIEW'].includes(d.status)
  );
}
export function publicCase(c: Awaited<ReturnType<typeof access>>) {
  return {
    ...c,
    documents: c.documents.map(({ objectKey: _objectKey, ...d }) => d),
    requirementReviews: c.requirements,
    requirements: checklist(c.entity.companyType, c.profile as any),
  };
}
