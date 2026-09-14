import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { writeFileSync } from 'node:fs';
import { hash } from '../packages/rules/src';
const db = new PrismaClient();
async function main() {
  const events = await db.auditEvent.findMany({ orderBy: { sequence: 'asc' } });
  let previous = 'GENESIS';
  for (const e of events) {
    const { id: _id, sequence: _sequence, hash: digest, ...data } = e;
    if (
      e.previousHash !== previous ||
      hash({ ...data, createdAt: e.createdAt.toISOString() }) !== digest
    )
      throw new Error('Audit integrity failure at ' + e.sequence);
    previous = digest;
  }
  let auditProtected = false,
    documentProtected = false;
  try {
    await db.$executeRaw`UPDATE "AuditEvent" SET action = 'tampered' WHERE id = ${events[0].id}::uuid`;
  } catch {
    auditProtected = true;
  }
  const d = await db.document.findFirst();
  if (d) {
    try {
      await db.$executeRaw`UPDATE "Document" SET sha256 = 'tampered' WHERE id = ${d.id}::uuid`;
    } catch {
      documentProtected = true;
    }
  }
  if (!auditProtected || !documentProtected)
    throw new Error('Immutable database protections failed');
  const report = {
    checkedAt: new Date().toISOString(),
    eventCount: events.length,
    chainValid: true,
    auditUpdateDenied: auditProtected,
    documentHashUpdateDenied: documentProtected,
  };
  writeFileSync(
    'docs/testing/integrity-report.json',
    JSON.stringify(report, null, 2) + '\n',
  );
  console.log(report);
}
main().finally(() => db.$disconnect());
