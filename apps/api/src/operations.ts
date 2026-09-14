import {
  Controller,
  Get,
  Post,
  Req,
  Param,
  UseGuards,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { db, transaction, audit } from './database';
import { AuthGuard, requireRole, type AuthRequest } from './auth';
import { access, own, writable } from './access';
@Controller('api/v1')
@UseGuards(AuthGuard)
export class OperationsController {
  @Get('icv-cases/:id/jobs') async jobs(
    @Req() req: AuthRequest,
    @Param('id') id: string,
  ) {
    const c = await access(req.actor, id);
    return c.documents.map((d) => ({
      documentId: d.id,
      name: d.name,
      status: d.status,
      job: d.job,
    }));
  }
  @Post('jobs/:id/cancel') async cancel(
    @Req() req: AuthRequest,
    @Param('id') id: string,
  ) {
    requireRole(req.actor, ['OWNER', 'PREPARER']);
    const job = await db.jobRun.findUnique({
      where: { id },
      include: { document: true },
    });
    if (!job) throw new NotFoundException();
    return transaction(req.actor, async (tx) => {
      const c = await access(req.actor, job.document.caseId, tx);
      own(req.actor, c);
      writable(c);
      const result = await tx.jobRun.updateMany({
        where: { id, status: 'QUEUED' },
        data: {
          status: 'CANCELLED',
          error: 'Cancelled before processing; retry to scan and parse',
        },
      });
      if (!result.count)
        throw new ConflictException('Only queued jobs may be cancelled safely');
      await tx.document.update({
        where: { id: job.documentId },
        data: { status: 'PROCESSING_FAILED' },
      });
      await audit(tx, req.actor, 'extraction.cancelled', id, {}, c.id);
      return { ok: true };
    });
  }
  @Get('admin/jobs') async admin(@Req() req: AuthRequest) {
    requireRole(req.actor, ['PLATFORM_ADMIN']);
    const grouped = await db.jobRun.groupBy({
      by: ['status'],
      _count: { id: true },
    });
    return {
      jobs: grouped,
      queuedEvents: await db.outboxEvent.count({
        where: { deliveredAt: null },
      }),
      pendingIdempotency: await db.idempotencyRecord.count({
        where: { result: { path: ['pending'], equals: true } },
      }),
    };
  }
}
