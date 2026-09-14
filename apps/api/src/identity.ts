import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Req,
  Res,
  Param,
  UseGuards,
  BadRequestException,
  UnauthorizedException,
  ForbiddenException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { randomBytes, createHash, randomUUID } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { z } from 'zod';
import { db, transaction, audit } from './database';
import {
  AuthGuard,
  createSession,
  digest,
  requireRole,
  type AuthRequest,
} from './auth';
import { termsVersion } from './production';
const publicBase = () => process.env.OIDC_ISSUER || '';
const internalBase = () => process.env.OIDC_INTERNAL_URL || publicBase();
const client = () => process.env.OIDC_CLIENT_ID || 'qeemah-web';
const callback = () => process.env.WEB_ORIGIN + '/api/v1/auth/callback';
const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax' as const,
  path: '/api/v1/auth',
  maxAge: 600000,
};
@Controller('api/v1/auth')
export class IdentityController {
  @Post('terms')
  @UseGuards(AuthGuard)
  async acceptTerms(@Req() req: AuthRequest, @Body() body: unknown) {
    const value = z
      .object({
        accepted: z.literal(true),
        version: z.literal(termsVersion()),
      })
      .strict()
      .parse(body);
    return transaction(req.actor, async (tx) => {
      const acceptedAt = new Date();
      await tx.membership.update({
        where: { id: req.actor.id },
        data: { termsVersion: value.version, termsAcceptedAt: acceptedAt },
      });
      await audit(tx, req.actor, 'terms.accepted', req.actor.id, {
        version: value.version,
        acceptedAt: acceptedAt.toISOString(),
        scope:
          process.env.DEPLOYMENT_ENV === 'production'
            ? 'Published terms and privacy notice'
            : 'Synthetic local POC acknowledgement',
      });
      return { version: value.version, acceptedAt };
    });
  }
  @Get('configuration') configuration() {
    return {
      oidcEnabled: !!publicBase(),
      termsVersion: termsVersion(),
      termsUrl: process.env.TERMS_URL || '/about',
      privacyUrl: process.env.PRIVACY_URL || '/about',
      operator: process.env.OPERATOR_NAME || null,
      supportEmail: process.env.SUPPORT_EMAIL || null,
      hostingRegion: process.env.HOSTING_REGION || null,
      production: process.env.DEPLOYMENT_ENV === 'production',
      loginUrl: '/api/v1/auth/login',
      registrationUrl: '/api/v1/auth/login?register=1',
      accountUrl: publicBase() + '/account',
      demoEnabled: process.env.DEMO_MODE === 'true',
    };
  }
  @Get('login') async login(@Req() req: Request, @Res() res: Response) {
    if (!publicBase())
      throw new BadRequestException('Identity provider is not configured');
    const state = randomBytes(32).toString('hex'),
      verifier = randomBytes(48).toString('base64url'),
      nonce = randomBytes(32).toString('hex');
    await db.authChallenge.create({
      data: {
        hash: digest(state),
        verifier,
        nonce,
        expiresAt: new Date(Date.now() + 600000),
        invitation:
          typeof req.query.invitation === 'string'
            ? req.query.invitation
            : null,
      },
    });
    res.cookie('qf_oidc', state, {
      ...cookieOptions,
      secure: process.env.COOKIE_SECURE === 'true',
    });
    const endpoint = req.query.register === '1' ? 'registrations' : 'auth';
    const url = new URL(publicBase() + '/protocol/openid-connect/' + endpoint);
    for (const [k, v] of Object.entries({
      client_id: client(),
      response_type: 'code',
      scope: 'openid email profile',
      redirect_uri: callback(),
      state,
      nonce,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
    }))
      url.searchParams.set(k, v);
    res.redirect(url.toString());
  }
  @Get('callback') async callback(@Req() req: Request, @Res() res: Response) {
    const { code, state } = z
      .object({ code: z.string().max(4000), state: z.string().length(64) })
      .parse(req.query);
    if (req.cookies.qf_oidc !== state)
      throw new UnauthorizedException('Login state mismatch');
    const challenge = await db.authChallenge.findUnique({
      where: { hash: digest(state) },
    });
    if (!challenge || challenge.expiresAt < new Date())
      throw new UnauthorizedException('Login expired');
    const consumed = await db.authChallenge.deleteMany({
      where: { hash: challenge.hash },
    });
    if (!consumed.count) throw new UnauthorizedException('Login already used');
    const response = await fetch(
      internalBase() + '/protocol/openid-connect/token',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: client(),
          code,
          redirect_uri: callback(),
          code_verifier: challenge.verifier,
        }),
        signal: AbortSignal.timeout(15000),
      },
    );
    if (!response.ok)
      throw new UnauthorizedException('Identity code exchange failed');
    const tokens = (await response.json()) as { id_token: string };
    const { payload } = await jwtVerify(
      tokens.id_token,
      createRemoteJWKSet(
        new URL(internalBase() + '/protocol/openid-connect/certs'),
      ),
      { issuer: publicBase(), audience: client() },
    );
    if (
      payload.nonce !== challenge.nonce ||
      payload.email_verified !== true ||
      typeof payload.email !== 'string' ||
      !payload.sub
    )
      throw new UnauthorizedException('A verified email is required');
    const subject = 'oidc:' + payload.sub,
      email = payload.email.toLowerCase();
    let membership = await db.membership.findFirst({
      where: { subject, active: true },
      orderBy: [{ tenant: { kind: 'desc' } }, { id: 'asc' }],
    });
    if (challenge.invitation) {
      const invitation = await db.invitation.findFirst({
        where: {
          tokenHash: digest(challenge.invitation),
          status: 'PENDING',
          expiresAt: { gt: new Date() },
          email,
        },
      });
      if (!invitation)
        throw new ForbiddenException(
          'Invitation is invalid or belongs to another email',
        );
      membership = await db.$transaction(async (tx) => {
        const used = await tx.invitation.updateMany({
          where: { id: invitation.id, status: 'PENDING' },
          data: { status: 'ACCEPTED' },
        });
        if (!used.count)
          throw new ConflictException('Invitation was already used');
        return tx.membership.upsert({
          where: {
            subject_tenantId: { subject, tenantId: invitation.tenantId },
          },
          create: {
            subject,
            email,
            tenantId: invitation.tenantId,
            name: String(payload.name || email),
            role: invitation.role,
          },
          update: { active: true, role: invitation.role },
        });
      });
    }
    if (!membership) {
      if (await db.membership.count({ where: { subject } }))
        throw new ForbiddenException(
          'Workspace access has been revoked; contact your administrator',
        );
      membership = await db.$transaction(async (tx) => {
        const tenant = await tx.tenant.create({
          data: {
            name: String(payload.name || email) + "'s company",
            kind: 'COMPANY',
          },
        });
        return tx.membership.create({
          data: {
            subject,
            email,
            name: String(payload.name || email),
            tenantId: tenant.id,
            role: 'OWNER',
          },
        });
      });
    }
    const tenant = await db.tenant.findUniqueOrThrow({
      where: { id: membership.tenantId },
    });
    const actor = {
      id: membership.id,
      name: membership.name,
      role: membership.role as any,
      tenantId: tenant.id,
      tenantName: tenant.name,
      kind: tenant.kind,
      requestId: randomUUID(),
    };
    await transaction(actor, (tx) =>
      audit(
        tx,
        actor,
        challenge.invitation ? 'invitation.accepted' : 'identity.signed_in',
        membership!.id,
        { provider: 'OIDC', verifiedEmail: true },
      ),
    );
    const token = await createSession(
      membership.id,
      'OIDC',
      Math.min(
        3600000,
        Math.max(60000, Number(payload.exp) * 1000 - Date.now()),
      ),
    );
    res.clearCookie('qf_oidc', { path: '/api/v1/auth' });
    res.cookie('qf_session', token, {
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.COOKIE_SECURE === 'true',
      maxAge: 3600000,
      path: '/',
    });
    res.redirect(
      process.env.WEB_ORIGIN +
        (tenant.kind === 'COMPANY' ? '/?view=entities' : '/?view=overview'),
    );
  }
}
@Controller('api/v1')
@UseGuards(AuthGuard)
export class TeamController {
  @Get('memberships') members(@Req() req: AuthRequest) {
    return db.membership.findMany({
      where: { tenantId: req.actor.tenantId },
      select: { id: true, name: true, email: true, role: true, active: true },
    });
  }
  @Get('workspaces') async workspaces(@Req() req: AuthRequest) {
    const current = await db.membership.findUniqueOrThrow({
      where: { id: req.actor.id },
    });
    return db.membership.findMany({
      where: { subject: current.subject, active: true },
      select: {
        id: true,
        role: true,
        tenant: { select: { id: true, name: true, kind: true } },
      },
    });
  }
  @Post('workspaces/switch') async switch(
    @Req() req: AuthRequest,
    @Body() body: unknown,
  ) {
    const { membershipId } = z.object({ membershipId: z.uuid() }).parse(body);
    const current = await db.membership.findUniqueOrThrow({
      where: { id: req.actor.id },
    });
    const target = await db.membership.findFirst({
      where: { id: membershipId, subject: current.subject, active: true },
    });
    if (!target) throw new NotFoundException();
    if (!req.cookies.qf_session)
      throw new BadRequestException(
        'Workspace switch requires a browser session',
      );
    await db.session.update({
      where: { hash: digest(req.cookies.qf_session) },
      data: { membershipId },
    });
    return { ok: true };
  }
  @Patch('memberships/:id') async member(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    requireRole(req.actor, ['OWNER', 'CB_ADMIN', 'PLATFORM_ADMIN']);
    const data = z
      .object({
        role: z.enum([
          'OWNER',
          'PREPARER',
          'REVIEWER',
          'SIGNATORY',
          'AUDITOR',
          'CB_ADMIN',
          'CB_REVIEWER',
          'PLATFORM_ADMIN',
        ]),
        active: z.boolean(),
      })
      .strict()
      .parse(body);
    if (
      (req.actor.kind === 'PLATFORM' && data.role !== 'PLATFORM_ADMIN') ||
      (req.actor.kind !== 'PLATFORM' && data.role === 'PLATFORM_ADMIN') ||
      (req.actor.kind === 'COMPANY' && data.role.startsWith('CB_')) ||
      (req.actor.kind === 'CB' && !data.role.startsWith('CB_'))
    )
      throw new BadRequestException(
        'Role does not belong to this workspace type',
      );
    return transaction(req.actor, async (tx) => {
      const member = await tx.membership.findFirst({
        where: { id, tenantId: req.actor.tenantId },
      });
      if (!member) throw new NotFoundException();
      const admin =
        req.actor.kind === 'PLATFORM'
          ? 'PLATFORM_ADMIN'
          : req.actor.kind === 'CB'
            ? 'CB_ADMIN'
            : 'OWNER';
      if (
        member.active &&
        member.role === admin &&
        (!data.active || data.role !== admin) &&
        (await tx.membership.count({
          where: { tenantId: req.actor.tenantId, active: true, role: admin },
        })) <= 1
      )
        throw new ConflictException('Cannot remove the last workspace owner');
      const updated = await tx.membership.update({ where: { id }, data });
      if (!data.active)
        await tx.session.deleteMany({ where: { membershipId: id } });
      await audit(tx, req.actor, 'membership.updated', id, data);
      return { id: updated.id, role: updated.role, active: updated.active };
    });
  }
  @Get('invitations') invitations(@Req() req: AuthRequest) {
    requireRole(req.actor, ['OWNER', 'CB_ADMIN', 'PLATFORM_ADMIN']);
    return db.invitation.findMany({
      where: { tenantId: req.actor.tenantId },
      select: {
        id: true,
        email: true,
        role: true,
        status: true,
        expiresAt: true,
      },
    });
  }
  @Post('invitations') async invite(
    @Req() req: AuthRequest,
    @Body() body: unknown,
  ) {
    requireRole(req.actor, ['OWNER', 'CB_ADMIN', 'PLATFORM_ADMIN']);
    const data = z
      .object({
        email: z.email(),
        role: z.enum([
          'PREPARER',
          'REVIEWER',
          'SIGNATORY',
          'AUDITOR',
          'CB_ADMIN',
          'CB_REVIEWER',
          'PLATFORM_ADMIN',
        ]),
      })
      .parse(body);
    if (
      (req.actor.kind === 'PLATFORM' && data.role !== 'PLATFORM_ADMIN') ||
      (req.actor.kind !== 'PLATFORM' && data.role === 'PLATFORM_ADMIN') ||
      (req.actor.kind === 'COMPANY' && data.role.startsWith('CB_')) ||
      (req.actor.kind === 'CB' && !data.role.startsWith('CB_'))
    )
      throw new BadRequestException('Invalid workspace role');
    const token = randomBytes(32).toString('hex');
    const invitation = await transaction(req.actor, async (tx) => {
      const i = await tx.invitation.create({
        data: {
          tenantId: req.actor.tenantId,
          email: data.email.toLowerCase(),
          role: data.role,
          createdBy: req.actor.id,
          tokenHash: digest(token),
          expiresAt: new Date(Date.now() + 7 * 86400000),
        },
      });
      await audit(tx, req.actor, 'invitation.created', i.id, {
        role: data.role,
      });
      return i;
    });
    return {
      id: invitation.id,
      expiresAt: invitation.expiresAt,
      acceptUrl:
        process.env.WEB_ORIGIN + '/api/v1/auth/login?invitation=' + token,
    };
  }
  @Patch('invitations/:id') async revoke(
    @Req() req: AuthRequest,
    @Param('id') id: string,
  ) {
    requireRole(req.actor, ['OWNER', 'CB_ADMIN', 'PLATFORM_ADMIN']);
    return transaction(req.actor, async (tx) => {
      const result = await tx.invitation.updateMany({
        where: { id, tenantId: req.actor.tenantId, status: 'PENDING' },
        data: { status: 'REVOKED' },
      });
      if (!result.count) throw new NotFoundException();
      await audit(tx, req.actor, 'invitation.revoked', id);
      return { ok: true };
    });
  }
  @Patch('tenants/current') async tenant(
    @Req() req: AuthRequest,
    @Body() body: unknown,
  ) {
    requireRole(req.actor, ['OWNER', 'CB_ADMIN', 'PLATFORM_ADMIN']);
    const data = z
      .object({
        name: z.string().trim().min(2).max(160),
        retentionDays: z.number().int().min(1).max(3650),
      })
      .parse(body);
    return transaction(req.actor, async (tx) => {
      const t = await tx.tenant.update({
        where: { id: req.actor.tenantId },
        data,
      });
      await audit(tx, req.actor, 'tenant.updated', t.id, data);
      return t;
    });
  }
  @Get('tenants/current') tenantInfo(@Req() req: AuthRequest) {
    return db.tenant.findUniqueOrThrow({ where: { id: req.actor.tenantId } });
  }
}
