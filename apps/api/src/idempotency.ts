import {
  Injectable,
  type NestInterceptor,
  type ExecutionContext,
  type CallHandler,
  ConflictException,
  BadRequestException,
  HttpException,
} from '@nestjs/common';
import { from, lastValueFrom } from 'rxjs';
import { createHash } from 'node:crypto';
import { db, json } from './database';
import { hash } from '@qeemah/rules';
import type { AuthRequest } from './auth';
// A durable reservation prevents replay after an ambiguous connection failure.
// Pending requests are never automatically retried; operators inspect the audit record.
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler) {
    const req = ctx.switchToHttp().getRequest<AuthRequest>();
    const key = req.headers['idempotency-key'];
    if (!key || !req.actor || !['POST', 'PATCH', 'DELETE'].includes(req.method))
      return next.handle();
    return from(this.execute(ctx, next, req, key));
  }
  async execute(
    ctx: ExecutionContext,
    next: CallHandler,
    req: AuthRequest,
    key: string | string[],
  ) {
    if (typeof key !== 'string' || !/^[A-Za-z0-9_-]{16,128}$/.test(key))
      throw new BadRequestException(
        'Idempotency-Key must contain 16–128 safe characters',
      );
    if (req.headers['content-type']?.includes('multipart'))
      throw new BadRequestException(
        'Use document hashes for multipart upload deduplication',
      );
    const id = createHash('sha256')
      .update(req.actor.id + '|' + key)
      .digest('hex');
    const fingerprint = hash({
      method: req.method,
      path: req.originalUrl,
      body: req.body ?? null,
    });
    const reserved = await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${id}))`;
      const old = await tx.idempotencyRecord.findUnique({ where: { id } });
      if (old) {
        if (old.fingerprint !== fingerprint)
          throw new ConflictException(
            'Idempotency key reused with a different request',
          );
        const result = old.result as any;
        if (result.pending)
          throw new ConflictException(
            'Request is running or its outcome needs audit review',
          );
        return result;
      }
      await tx.idempotencyRecord.create({
        data: {
          id,
          actorId: req.actor.id,
          fingerprint,
          result: { pending: true },
        },
      });
      return null;
    });
    if (reserved) {
      ctx.switchToHttp().getResponse().status(reserved.status);
      return reserved.body;
    }
    try {
      const body = await lastValueFrom(next.handle());
      const status = ctx.switchToHttp().getResponse().statusCode;
      await db.idempotencyRecord.update({
        where: { id },
        data: { result: json({ body, status }) },
      });
      return body;
    } catch (e) {
      if (e instanceof HttpException && e.getStatus() < 500)
        await db.idempotencyRecord.delete({ where: { id } });
      throw e;
    }
  }
}
