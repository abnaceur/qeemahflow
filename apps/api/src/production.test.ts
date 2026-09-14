import { describe, expect, test } from 'vitest';
import { productionChecks } from './production';

const production = {
  DEPLOYMENT_ENV: 'production',
  DEMO_MODE: 'false',
  COOKIE_SECURE: 'true',
  WEB_ORIGIN: 'https://app.example.ae',
  OIDC_ISSUER: 'https://identity.example.ae/realms/qeemah',
  OIDC_INTERNAL_URL: 'https://identity.example.ae/realms/qeemah',
  OIDC_JWKS_URL:
    'https://identity.example.ae/realms/qeemah/protocol/openid-connect/certs',
  DATABASE_URL:
    'postgresql://user:password@db.example.ae/db?sslmode=verify-full',
  REDIS_URL: 'rediss://:password@redis.example.ae:6380',
  S3_ENDPOINT: 'https://object.example.ae',
  EVIDENCE_ENCRYPTION_KEY: 'a'.repeat(64),
  TERMS_VERSION: '2026-09-10',
  TERMS_URL: 'https://app.example.ae/legal/terms',
  PRIVACY_URL: 'https://app.example.ae/legal/privacy',
  OPERATOR_NAME: 'Operator',
  SUPPORT_EMAIL: 'support@example.ae',
  HOSTING_REGION: 'UAE',
  SMTP_HOST: 'smtp.example.ae',
  SMTP_USER: 'user',
  SMTP_PASSWORD: 'password',
  SMTP_SECURE: 'true',
};

describe('production configuration', () => {
  test('blocks experimental AI even when other production settings are complete', () => {
    expect(
      productionChecks({ ...production, CB_AI_ENABLED: 'true' }).find(
        (c) => c.id === 'unqualified-ai-disabled',
      )?.pass,
    ).toBe(false);
  });
  test('accepts only the complete secure configuration', () => {
    expect(productionChecks(production).every((check) => check.pass)).toBe(
      true,
    );
  });
  test('rejects local/demo settings', () => {
    const local = {
      ...production,
      DEMO_MODE: 'true',
      WEB_ORIGIN: 'http://localhost:3000',
    };
    expect(
      productionChecks(local)
        .filter((check) => !check.pass)
        .map((check) => check.id),
    ).toEqual(expect.arrayContaining(['demo-disabled', 'public-origin']));
  });
});
