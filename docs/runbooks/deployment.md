# Deployment

Default Compose is a loopback-only local POC. Generate `.env` with `python3 scripts/local-env.py`, then `docker compose up --build -d`. On the current host, classic Docker builder avoids a BuildKit registry-DNS issue: `DOCKER_BUILDKIT=0 docker compose build`. API startup applies migrations and an idempotent fictional seed. PostgreSQL, SeaweedFS S3, Keycloak, Redis and ClamAV use persistent volumes.

## Production release gate

The repository now includes [`.env.production.example`](../../.env.production.example). It is a template for a managed secret store, never a deployment configuration to commit. Copy the required values to the deployment environment and run:

```sh
pnpm preflight:production
pnpm check
pnpm build
pnpm contracts:generate
```

`DEPLOYMENT_ENV=production` makes API startup fail if demo access, insecure cookies, non-HTTPS public identity/storage endpoints, unencrypted database/Redis transport, unversioned POC terms, missing legal-operator details, unprovisioned evidence key, or unauthenticated SMTP remain. The preflight makes the same requirements visible before deployment.

Deploy web and API behind a TLS-terminating ingress that only publishes the application and identity endpoints. Keep PostgreSQL, Redis, ClamAV, OCR workers and object storage in private network segments. Use distinct least-privilege database and S3 credentials, managed encrypted volumes, protected backups, secret rotation, central logs, health alerts and an exercised restore run. Run migrations as a separately controlled release job; do not run the local synthetic seed in a customer environment.

Before traffic is accepted, verify the production terms/privacy URLs and version, operator/support contact, hosting region, IdP redirect URIs, rate-limit policy, monitoring ownership, backup retention and incident contact. Use the platform administration workspace to add administrators, onboard CB organisations from an active independently reviewed directory, and review the release configuration panel. It does not bypass source review, practitioner approval or customer consent.

Browser OIDC PKCE, registration, email verification, TOTP, invitations and membership controls are implemented. Keycloak runs in development mode with H2 for local demonstration. Mailpit receives local verification/digest mail. No production UAE Pass or MoIAT integration is configured.

Before customer data: disable DEMO_MODE, separate seed/migration tasks, configure a production OIDC issuer and PostgreSQL-backed Keycloak, enforce HTTPS and private service networking, use least-privilege runtime DB/S3 credentials, provision encrypted host/database volumes and managed key rotation, exercise recovery and monitoring, and complete legal/practitioner review. The append-only audit requires separate runtime permissions and external checkpoints against privileged-administrator tampering.

The CPU worker supports English/Arabic OCR and PDF/XLSX/CSV parsing. Optional Docling/Paddle/local-vLLM adapters require offline models and separately reviewed dependencies/hardware. They are not required by default and no unmeasured GPU capacity is promised. Hosted AI is disabled.

Formula publication requires controlled sources, official workbook fixtures, practitioner review and two distinct approvals. Until then, use the labelled preliminary handoff. Never enable government-browser automation or undocumented APIs. Runtime restart policies are not high availability. Review the container scan and applicability report for the exact built images before any pilot.
