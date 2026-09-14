import { db, audit, transaction } from './database';
import { getObject, scan } from './storage';
import { extractionOutputSchema, type Actor } from '@qeemah/contracts';
let busy = false;
export async function processJobs(jobId?: string) {
  if (busy) return;
  busy = true;
  try {
    const job = await db.jobRun.findFirst({
      where: {
        status: 'QUEUED',
        attempts: { lt: 3 },
        ...(jobId ? { id: jobId } : {}),
      },
      orderBy: { createdAt: 'asc' },
      include: { document: true },
    });
    if (!job) return;
    const claimed = await db.jobRun.updateMany({
      where: { id: job.id, status: 'QUEUED' },
      data: {
        status: 'RUNNING',
        attempts: { increment: 1 },
        leaseUntil: new Date(Date.now() + 240000),
      },
    });
    if (!claimed.count) return;
    const d = job.document;
    const actor: Actor = {
      id: 'local-worker',
      name: 'Local document processor',
      tenantId: d.tenantId,
      tenantName: '',
      role: 'PLATFORM_ADMIN',
      kind: 'SYSTEM',
      requestId: job.id,
    };
    try {
      const body = await getObject(d.objectKey);
      if (!(await scan(body))) {
        await transaction(actor, async (tx) => {
          await tx.document.update({
            where: { id: d.id },
            data: { status: 'QUARANTINED' },
          });
          await tx.jobRun.update({
            where: { id: job.id },
            data: { status: 'FAILED', error: 'MALWARE_DETECTED' },
          });
          await audit(tx, actor, 'document.quarantined', d.id, {}, d.caseId);
        });
        return;
      }
      let fields: {
        key: string;
        value: string | null;
        source: string;
        confidence: number;
        coordinates?: any;
      }[] = [];
      let method = 'manual-required';
      let extracted: any = null;
      if (process.env.AI_WORKER_URL) {
        const form = new FormData();
        form.set(
          'file',
          new Blob([new Uint8Array(body)], { type: d.mime }),
          d.name,
        );
        const response = await fetch(process.env.AI_WORKER_URL + '/extract', {
          method: 'POST',
          body: form,
          signal: AbortSignal.timeout(180000),
        });
        if (!response.ok)
          throw new Error(
            'Local parser rejected the document; inspect format and limits',
          );
        extracted = extractionOutputSchema.parse(await response.json());
        fields = extracted.fields;
        method = extracted.processor;
      }
      await transaction(actor, async (tx) => {
        if (fields.length)
          await tx.extractedField.createMany({
            data: fields
              .filter((f) => f.value !== null)
              .map((f) => ({
                tenantId: d.tenantId,
                caseId: d.caseId,
                documentId: d.id,
                key: f.key,
                value: f.value!,
                source: f.source,
                confidence: f.confidence,
                method,
                coordinates: f.coordinates || undefined,
              })),
          });
        await tx.document.update({
          where: { id: d.id },
          data: {
            status: 'NEEDS_HUMAN_REVIEW',
            extraction: extracted || undefined,
          },
        });
        await tx.jobRun.update({
          where: { id: job.id },
          data: { status: 'COMPLETED', error: null },
        });
        await tx.icvCase.update({
          where: { id: d.caseId },
          data: { version: { increment: 1 }, validationVersion: null },
        });
        await audit(
          tx,
          actor,
          'extraction.completed',
          d.id,
          { fieldCount: fields.length, method },
          d.caseId,
        );
      });
    } catch (error) {
      await transaction(actor, async (tx) => {
        await tx.document.update({
          where: { id: d.id },
          data: { status: 'PROCESSING_FAILED' },
        });
        await tx.jobRun.update({
          where: { id: job.id },
          data: {
            status: 'FAILED',
            error:
              error instanceof Error
                ? error.message.slice(0, 200)
                : 'Processing failed',
          },
        });
        await audit(tx, actor, 'extraction.failed', d.id, {}, d.caseId);
      });
    }
  } finally {
    busy = false;
  }
}
export async function recoverJobs() {
  await db.jobRun.updateMany({
    where: { status: 'RUNNING', leaseUntil: { lt: new Date() } },
    data: { status: 'QUEUED' },
  });
}
