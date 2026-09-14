import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { Request } from 'express';
import type { Actor, Role } from '@qeemah/contracts';
import { termsVersion } from './production';
import { db } from './database';
export type AuthRequest = Request & { actor: Actor };
export const digest = (s: string) =>
  createHash('sha256').update(s).digest('hex');
let jwks: ReturnType<typeof createRemoteJWKSet> | undefined;
export async function createSession(
  membershipId: string,
  kind = 'DEMO',
  duration = 8 * 3600000,
) {
  const token = randomBytes(32).toString('hex');
  await db.session.create({
    data: {
      hash: digest(token),
      membershipId,
      kind,
      expiresAt: new Date(Date.now() + duration),
    },
  });
  return token;
}
export function mutationOrigin(req: Request) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return;
  const origin = req.headers.origin;
  if (origin !== process.env.WEB_ORIGIN)
    throw new ForbiddenException('Request origin is not allowed');
}
@Injectable()
export class AuthGuard implements CanActivate {
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<AuthRequest>();
    let member;
    const token = req.headers.authorization?.replace(/^Bearer /, '');
    if (token) {
      if (!process.env.OIDC_ISSUER || !process.env.OIDC_JWKS_URL)
        throw new UnauthorizedException('OIDC is not configured');
      try {
        jwks ??= createRemoteJWKSet(new URL(process.env.OIDC_JWKS_URL));
        const { payload } = await jwtVerify(token, jwks, {
          issuer: process.env.OIDC_ISSUER,
          audience: process.env.OIDC_AUDIENCE || 'qeemah-api',
        });
        const tenantId = req.headers['x-tenant-id'];
        if (typeof tenantId !== 'string') throw new Error();
        member = await db.membership.findUnique({
          where: {
            subject_tenantId: {
              subject: 'oidc:' + (payload.sub || ''),
              tenantId,
            },
          },
          include: { tenant: true },
        });
      } catch {
        throw new UnauthorizedException('Invalid identity or workspace');
      }
    } else {
      mutationOrigin(req);
      const session = req.cookies?.qf_session;
      if (!session) throw new UnauthorizedException('Sign in to continue');
      const record = await db.session.findUnique({
        where: { hash: digest(session) },
      });
      if (
        !record ||
        record.expiresAt < new Date() ||
        (record.kind === 'DEMO' && process.env.DEMO_MODE !== 'true')
      )
        throw new UnauthorizedException('Session expired');
      member = await db.membership.findUnique({
        where: { id: record.membershipId },
        include: { tenant: true },
      });
    }
    if (!member || !member.active)
      throw new UnauthorizedException('Workspace membership not found');
    const termsRequired =
      member.subject.startsWith('oidc:') &&
      member.termsVersion !== termsVersion();
    const authPath = req.path.replace(/\/$/, '');
    if (
      termsRequired &&
      ![
        '/api/v1/auth/me',
        '/api/v1/auth/terms',
        '/api/v1/auth/logout',
      ].includes(authPath)
    )
      throw new ForbiddenException(
        'Review and acknowledge the POC terms before using the workspace',
      );
    req.actor = {
      termsRequired,
      id: member.id,
      name: member.name,
      role: member.role as Role,
      tenantId: member.tenantId,
      tenantName: member.tenant.name,
      kind: member.tenant.kind,
      requestId: randomUUID(),
    };
    return true;
  }
}
export function requireRole(actor: Actor, roles: Role[]) {
  if (!roles.includes(actor.role))
    throw new ForbiddenException('Your role cannot perform this action');
}
