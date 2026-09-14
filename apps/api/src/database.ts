import { PrismaClient, Prisma } from '@prisma/client';
import { hash } from '@qeemah/rules';
import type { Actor } from '@qeemah/contracts';
export const db = new PrismaClient();
export type Tx = Prisma.TransactionClient;
export const json = (v: unknown) =>
  JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
export async function transaction<T>(
  actor: Actor,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${actor.tenantId}))`;
      return fn(tx);
    },
    { timeout: 20000 },
  );
}
export async function audit(
  tx: Tx,
  actor: Actor,
  action: string,
  targetId: string,
  payload: unknown = {},
  caseId?: string,
) {
  // One global lock gives the immutable chain a deterministic order across tenants.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(87642019)`;
  const last = await tx.auditEvent.findFirst({ orderBy: { sequence: 'desc' } });
  const event = {
    tenantId: actor.tenantId,
    caseId: caseId || null,
    actorId: actor.id,
    action,
    targetId,
    payload: json(payload),
    previousHash: last?.hash || 'GENESIS',
    requestId: actor.requestId,
    createdAt: new Date(),
  };
  await tx.auditEvent.create({
    data: {
      ...event,
      hash: hash({ ...event, createdAt: event.createdAt.toISOString() }),
    },
  });
  await tx.outboxEvent.create({
    data: {
      tenantId: actor.tenantId,
      topic: action,
      payload: json({ targetId, caseId: caseId || null }),
    },
  });
}
