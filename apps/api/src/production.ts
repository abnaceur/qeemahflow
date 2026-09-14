// Fail closed before accepting customer traffic. This validates configuration,
// not legal/practitioner sign-off or the security of the hosting provider.
export function productionChecks(env: NodeJS.ProcessEnv = process.env) {
  const https = (v?: string) => {
    try {
      const u = new URL(v || '');
      return (
        u.protocol === 'https:' &&
        !['localhost', '127.0.0.1'].includes(u.hostname) &&
        !u.username &&
        !u.password
      );
    } catch {
      return false;
    }
  };
  const checks = [
    [
      'unqualified-ai-disabled',
      env.CB_AI_ENABLED !== 'true',
      'Keep the experimental CB model assistant disabled until independently qualified and a reviewed release enables it',
    ],
    [
      'demo-disabled',
      env.DEMO_MODE === 'false' && env.ALLOW_SYNTHETIC_DEMO !== 'true',
      'Disable synthetic personas',
    ],
    [
      'secure-cookies',
      env.COOKIE_SECURE === 'true',
      'Enable secure session cookies',
    ],
    [
      'public-origin',
      https(env.WEB_ORIGIN),
      'Configure the HTTPS application origin',
    ],
    [
      'identity',
      https(env.OIDC_ISSUER) &&
        https(env.OIDC_JWKS_URL) &&
        (!env.OIDC_INTERNAL_URL || https(env.OIDC_INTERNAL_URL)),
      'Configure a production HTTPS identity provider',
    ],
    [
      'database-tls',
      /[?&]sslmode=(verify-full|require)(&|$)/.test(env.DATABASE_URL || ''),
      'Require TLS on the runtime database connection',
    ],
    [
      'object-storage-tls',
      https(env.S3_ENDPOINT),
      'Configure private HTTPS object storage',
    ],
    [
      'redis-tls',
      env.REDIS_URL?.startsWith('rediss://') === true,
      'Configure authenticated TLS Redis',
    ],
    [
      'evidence-key',
      /^[a-f0-9]{64}$/i.test(env.EVIDENCE_ENCRYPTION_KEY || ''),
      'Provision the evidence encryption key',
    ],
    [
      'legal-terms',
      !!env.TERMS_VERSION &&
        !env.TERMS_VERSION.startsWith('poc-') &&
        https(env.TERMS_URL) &&
        https(env.PRIVACY_URL),
      'Publish reviewed, versioned terms and privacy notice',
    ],
    [
      'operator',
      !!env.OPERATOR_NAME && !!env.SUPPORT_EMAIL && !!env.HOSTING_REGION,
      'Configure operator, support contact and hosting region',
    ],
    [
      'mail-tls',
      !!env.SMTP_HOST &&
        !!env.SMTP_USER &&
        !!env.SMTP_PASSWORD &&
        (env.SMTP_SECURE === 'true' || env.SMTP_REQUIRE_TLS === 'true'),
      'Configure authenticated TLS mail delivery',
    ],
  ] as const;
  return checks.map(([id, pass, description]) => ({ id, pass, description }));
}
export function assertProductionConfiguration() {
  if (process.env.DEPLOYMENT_ENV !== 'production') return;
  const failures = productionChecks().filter((x) => !x.pass);
  if (failures.length)
    throw new Error(
      'Production configuration rejected: ' +
        failures.map((x) => x.id).join(', '),
    );
}
export const termsVersion = () => process.env.TERMS_VERSION || 'poc-2026-09-09';
