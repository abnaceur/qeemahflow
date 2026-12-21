# QeemahFlow

A bilingual workspace for UAE companies preparing In-Country Value evidence.

<p align="center">
  <img src="docs/portfolio/qeemahflow.webp" width="552" alt="An open teal folder with a magnifier checking a document.">
</p>

Choose an In-Country Value calculation and follow it back to the record behind it. The company team can resolve missing evidence before sharing a package with its reviewer.

The bilingual prototype supports preparation and collaboration. A certifying body makes the official decision. The walkthrough uses a fictional company and sample financial records.

`TypeScript` · `Python` · `Docling` · `PostgreSQL` · `Redis`

[Demo · 5:10](https://github.com/abnaceur/personal-website/blob/main/public/film/qeemahflow.mp4) (private portfolio access) · [Run locally](#run-locally)

## Project notes

An independent bilingual ICV preparation and certifying-body collaboration POC for UAE companies. Original navy, teal and sand branding; English/Arabic responsive layouts; local document processing; evidence-linked calculations with controlled rule activation.

The application implements company onboarding, evidence preparation, review and official-platform handoff. **It does not issue ICV certificates.** The retrieved September 2025 workbook has eight passing calculation reference fixtures. The national formula remains a draft until an authorised practitioner reviews it and two distinct administrators approve activation. Preliminary preparation and CB collaboration work while that gate is closed.

## Run locally

Completed demo: [video and walkthrough](video/COMPLETE-DEMO.md), [company evidence pack](demo-assets/al-noor-complete/company-evidence-pack.pdf), and [verification report](docs/testing/complete-demo.md). The isolated demo calculator produces **45.6200%** for the fictional fixture, matching an independent recalculation in the official workbook. It supports simulated CB submission and sample certificate upload without enabling official scoring or issuance. The UI also displays the 25-entry public CB directory as a dated informational snapshot.

Use Docker Compose, Node 22 for host tooling, and at least 8 GB available RAM. First startup downloads images, dependencies and ClamAV signatures. No hosted AI service is required.

```sh
python3 scripts/local-env.py
docker compose up --build -d
```

Open **http://localhost:3000**. Select fictional Amal Hassan to explore the company workspace, Sara Mansour for independent review, Layla for declaration signing, and Yousef Ali for CB review. The sign-in and registration links use the local Keycloak service with email verification and TOTP. New accounts acknowledge the local POC conditions before entering a workspace. Verification emails appear in **http://localhost:28825** (Mailpit).

The QeemahFlow product landing page is at **http://localhost:3000/landing.html**. Its pilot contact form prepares an email draft; visitors send it from their own email app. The page links back to the local workspace demo.

The local demo account selector grants synthetic access and must be disabled before any customer pilot. Use fictional data only. The seed is idempotent and preserves existing edits. Keep `.env` and the evidence encryption key outside Git and retain the key separately with backups.

Published ports bind to loopback: web 3000, API 4110, identity 28888, mail UI 28825 / SMTP 28125, PostgreSQL 5438, S3 9100, OCR worker 8100, Redis 6388 and scanner 3310. The original MinIO volume is preserved under an optional recovery profile; default S3 storage is SeaweedFS (ADR 005).

If this machine's BuildKit DNS cannot resolve the registry, the tested fallback is `DOCKER_BUILDKIT=0 docker compose build`, followed by `docker compose up -d`.

## Workflows

- Company/CB tenant isolation, OIDC PKCE, verified-email provisioning, invitations, workspace membership roles and last-owner protection.
- Legal entities and reporting-period cases, conditional checklists, entity/period/age/standalone/WPS/supplier/export checks and decimal reconciliations.
- PDF, XLSX, CSV, PNG and JPG upload, ClamAV quarantine, AES-GCM storage, immutable source versions and expiring authorised downloads.
- Local PDF/text/table parsing and English/Arabic OCR, safe page previews, evidence coordinates, manual corrections and mandatory human approval.
- Ledger, procurement, payroll, assets and revenue column mapping, saved templates, row errors, approved imports and 1,000-row workflow coverage.
- Versioned deterministic formula expressions, official workbook parity fixtures, immutable input snapshots, component traces and isolated future-period scenarios.
- Independent company review and declaration, consented CB access and assignments, anchored queries, locked evidence packages and revocation.
- Optional [local AI CB review assistant](docs/testing/cb-ai-review.md): cited draft observations, human-reviewed company questions, stale-evidence protection and Qwen/Phi engineering evaluation. Experimental; not CB-validated or an approval/scoring engine.
- [Focused checks and CB-labelled validation](docs/testing/cb-labelled-validation.md): server-owned evidence quotations, explicit abstention, frozen datasets, independent labels/adjudication, held-out evaluation and policy-based qualification reports. Production AI remains blocked pending independent qualification.
- Bilingual PDF reports, working-paper XLSX, indexed ZIP/JSON exports and controlled official-template population after formula activation.
- External official-process tracking, separately verified certificate records, expiry alerts, legal holds, retention/deletion requests and audit history.
- Resource/directory snapshots, two-person activation, background jobs, idempotent requests, notifications and local email digests.

## Develop and verify

```sh
pnpm install --frozen-lockfile
pnpm db:generate
pnpm check
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
pnpm contracts:generate
pnpm format:check
```

## Production deployment

Use managed UAE-appropriate hosting, an approved identity provider and a managed secret store. Start from [`.env.production.example`](.env.production.example), provide the real configuration through the deployment platform, and run `pnpm preflight:production` before release. The API refuses to start with demo access, insecure transport, POC-only legal terms or missing operator/security configuration when `DEPLOYMENT_ENV=production`. The production runbook details release sequencing, private networking, migrations and recovery.

Browser tests require the running stack and create synthetic records. To run the API on the host, stop the Compose API/web first, keep dependencies running, and execute `pnpm exec tsx apps/api/src/main.ts` from the repository root, then `pnpm --filter @qeemah/web dev` in another terminal.

For backup: `pnpm exec tsx scripts/backup-local.ts`. This pauses local writers briefly, creates an authenticated encrypted archive, and restarts services. Test it with `pnpm exec tsx scripts/restore-check.ts PATH.qfb`; this restores into isolated temporary resources and checks audit/evidence integrity.

## Handoff

[Implementation status](IMPLEMENTATION_STATUS.md) · [Demo script](docs/demo/demo-script.md) · [Test evidence](docs/testing/test-report.md) · [OpenAPI](openapi/openapi.yaml) · [Architecture](docs/architecture/overview.md) · [Formula gate](docs/compliance/formula-verification.md) · [Legal drafts](docs/legal-drafts/README.md).

Practitioner approval, operator/legal facts, professional Arabic review, actual CB agreements and production hosting/key management remain external pilot gates. Optional Docling, PaddleOCR and GPU model adapters require separately provisioned local models; the default tested CPU parser and manual review remain available. No government API, UAE Pass integration, official bidding automation or government endorsement is claimed.
