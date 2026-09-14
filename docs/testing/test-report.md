# POC verification report

Latest addendum (10 September 2026): workbook-based demo estimation and the complete simulated CB-to-sample-certificate journey are implemented and verified. Typecheck, lint, 31 unit tests and 15 browser journeys pass. See [complete-demo.md](complete-demo.md) for the new scope, official-workbook numeric parity, isolation controls and limits. The older results below describe the prior verification baseline.

9 September 2026. Synthetic local data only. Host Linux x86_64 / Node 20.20; containers Node 22, PostgreSQL 16, Keycloak 26.7.3, Redis/BullMQ, ClamAV, S3-compatible SeaweedFS and local CPU OCR. Build-time/runtime image versions are recorded by the container reports.

## Application checks

- TypeScript across six packages, ESLint and **25 unit/domain/formula tests pass**. These include deterministic invariants, import validation, eight exact official-workbook fixtures and ITTI range boundaries.
- **13 Playwright end-to-end tests pass** against the complete Compose stack (final runtime run 55.3 seconds). They cover company/CB evidence and revocation; EN/AR responsive accessibility; CSRF, roles, MIME and concurrent edits; real EICAR quarantine; principal screens; external-certificate provenance; 1,000-row mapping, independent review/declaration, CB preparation handoff and bilingual exports; membership/invitations/legal hold/notifications; real OIDC/email/TOTP provisioning; resource gates and idempotent commands; dedicated platform administration; and owner-approved, time-limited support access.
- Axe WCAG 2/2.1 AA checks plus keyboard/RTL/mobile overflow smoke tests pass on the exercised routes. This is not a complete manual screen-reader or WCAG conformance audit. Screenshots contain fictional acceptance entities.
- The current national formula remains draft. Eight calculations match the retrieved official September 2025 workbook through LibreOffice; no practitioner approval is claimed. See `docs/compliance/formula-verification.md` and synthetic parity JSON.

## Processing, integrity and operations

- A **50-document synthetic extraction benchmark** covers CSV, XLSX, text PDF, English PNG and Arabic PNG. All 150 expected fields matched with evidence coordinates in the recorded CPU run. The layouts are deliberately controlled; these results do not establish arbitrary-document accuracy or measured human correction time.
- Audit hash-chain verification and database UPDATE denial for audit/source hashes pass (`integrity-report.json`). Immutable snapshot/resource constraints and segregation of duties are also exercised by workflow tests.
- Coordinated encrypted backup/restore verifies the authenticated archive, manifest hashes, restored database audit chain and up to 20 decrypted evidence hashes. SeaweedFS migration copied 18 pre-existing encrypted objects and verified byte equality; legacy storage remains preserved. See `backup-restore-report.json` and `storage-migration.json` for exact counts/time and identity-server restore coverage.
- Local sequential API p95 measurements: `/auth/me` 14.17 ms, `/icv-cases` 128.18 ms, `/notifications` 14.69 ms on an i9-10885H / 62 GiB reference host. Each has 20 measured reads after five warmups. This passes the local 500 ms gate; it is not a concurrent production load test.
- JavaScript audit and Python OSV audit report zero known application-package vulnerabilities. CycloneDX BOM/licence inventory covers the pnpm lockfile. Runtime OS/container findings are assessed separately in `security-review.md`. API/web/worker/Redis/ClamAV/Mailpit and the PostgreSQL runtime filesystem have zero high/critical findings. Four raw Keycloak/SeaweedFS entries have documented rejected-record or inactive-configuration dispositions; do not infer general production clearance from this local review.

## External gates and honest limits

Practitioner formula/eligibility approval, legal/operator facts, professional Arabic review, actual CB agreements and production hosting/security operations remain required. Optional large local model adapters are not hardware/model-benchmarked. No score, certificate, approval or government integration is faked to make a test pass.

Final Alpine images passed the 13 browser journeys and 50-document OCR benchmark. Real OIDC onboarding now requires an audited terms acknowledgement; the test verifies that the server denies case access before acceptance.

Fresh-volume startup passed in 30.18 seconds with an empty database, all migrations and the synthetic seed, then an authenticated seeded-case read through the web/API proxy (`clean-start.json`). Run `python3 scripts/clean-start.py` to repeat using isolated temporary Compose resources. The full browser/OCR suite runs against the main local stack. Recovery also booted a restored Keycloak realm successfully. No existing workspace volumes were overwritten by these exercises.

## CB workspace regression verification

The company-only sidebar label and preparation overview were incorrectly reused for CB accounts. The UI now derives the workspace label from the authenticated tenant kind and gives CB reviewers a shared-case overview with invitation/review links and open-query counts. Company-only entity/planning navigation is hidden for CB users, including redirects from those deep links. Platform users receive an administration workspace label.

All 13 browser journeys pass after the workspace and administration changes. The added tests check Yousef's CB identity, English/Arabic labels, invitation navigation, absence of company creation/planning actions, server denial for an unshared case, dedicated platform navigation, audited operations endpoints, and owner-controlled support access that revokes immediately. Web typecheck, lint, production build and 27 domain/configuration tests also pass. Screenshots: `cb-workspace-en.png` and `cb-workspace-ar.png`.
