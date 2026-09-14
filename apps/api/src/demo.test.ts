import 'reflect-metadata';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { assertDemo, assertDemoCB, demoInputs } from './demo';
import { calculateDefinition, nationalDraft } from '@qeemah/rules';
import { readFileSync } from 'node:fs';
const fixture = JSON.parse(
  readFileSync('demo-assets/al-noor-complete/manifest.json', 'utf8'),
);
afterEach(() => vi.unstubAllEnvs());
describe('Workbook demo isolation and input validation', () => {
  it('is disabled outside explicit demo and in production', () => {
    vi.stubEnv('DEMO_MODE', 'false');
    expect(() => assertDemo()).toThrow();
    vi.stubEnv('DEMO_MODE', 'true');
    vi.stubEnv('DEPLOYMENT_ENV', 'production');
    expect(() => assertDemo()).toThrow();
    vi.stubEnv('DEPLOYMENT_ENV', 'development');
    expect(() => assertDemo()).not.toThrow();
  });
  it('requires active unexpired and assigned CB consent', () => {
    vi.stubEnv('DEMO_MODE', 'true');
    vi.stubEnv('DEPLOYMENT_ENV', 'development');
    const req: any = {
      actor: { role: 'CB_REVIEWER', id: 'reviewer', tenantId: 'cb' },
    };
    const engagement = {
      cbTenantId: 'cb',
      status: 'ACTIVE',
      expiresAt: new Date(Date.now() + 60000),
      reviewerId: 'reviewer',
    };
    expect(() =>
      assertDemoCB(req, { engagements: [engagement] } as any),
    ).not.toThrow();
    for (const change of [
      { status: 'INVITED' },
      { status: 'REVOKED' },
      { expiresAt: new Date(0) },
      { reviewerId: 'other' },
      { cbTenantId: 'other' },
    ])
      expect(() =>
        assertDemoCB(req, {
          engagements: [{ ...engagement, ...change }],
        } as any),
      ).toThrow();
  });
  it('reproduces the fictional company score without practitioner approval', () => {
    const definition = nationalDraft('SERVICE_PROVIDER');
    expect(definition.practitioner).toBeNull();
    expect(
      calculateDefinition(definition, demoInputs(fixture.inputs)).score,
    ).toBe('45.6200');
  });
  it('rejects missing, negative, fractional headcount and inconsistent values', () => {
    for (const change of [
      { 'cost.weighted': undefined },
      { 'cost.weighted': '-1' },
      { 'cost.base': 'NaN' },
      { 'expat.count': '3.5' },
      { 'assets.uae': '9999999' },
      { 'revenue.export': '999999999' },
      { 'technology.itti': '1.1' },
      { 'sustainability.policies': '5' },
    ])
      expect(() => demoInputs({ ...fixture.inputs, ...change })).toThrow();
  });
});
