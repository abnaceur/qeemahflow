# QeemahFlow build contract

Version 1.0 · 9 September 2026. Operational interpretation of the user-supplied QeemahFlow specification. The original specification in the task remains authoritative when more detailed.

## Product and authority

Create one case per legal entity and reporting period. Prepare and validate evidence, calculate only verified deterministic estimates, plan future improvements and collaborate with an explicitly authorised CB. Official bidding, engagement, approval and issuance remain on the MoIAT ICV Platform. QeemahFlow must never represent itself as MoIAT-approved, an issuing authority, or a substitute for the official platform.

## Domain contracts

Tenant ownership is mandatory on business records. CB access derives from a live case grant, never from a generic CB role. Object access must recheck the case grant. Company source evidence is preserved as encrypted, hashed, immutable original versions. Material inputs require a source anchor and human approval; corrections retain prior values and a reason. Validation and scoring use approved current evidence only.

Use UUIDs, UTC timestamps, decimal strings, versioned JSON schemas, structured errors and optimistic concurrency. Expand the initial APIs with cursor pagination, per-command idempotency and full OpenAPI response types before pilot.

Roles: Company Owner, Preparer, Reviewer, Signatory; CB Administrator and Reviewer; Auditor; Platform Administrator. Distinct reviewer/signatory duties and last-owner protection must be added before submission readiness can be unlocked.

## Feature contracts and acceptance

| Feature        | Required acceptance                                                                                                                      |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Identity       | Keycloak OIDC login, verification/reset/MFA, invitation lifecycle; demo credentials disabled for customer data                           |
| Tenancy        | Cross-tenant database references and service reads rejected; every object route checks live consent                                      |
| Entity/case    | Trade/industrial licence, emirate/legal form, representatives, reporting period, profile; duplicate-case denial                          |
| Checklist      | Dynamic requirements, source/effective date, mandatory/conditional/waived/N/A distinctions; presence separate from validity              |
| Evidence       | PDF/XLSX/CSV/PNG/JPG; MIME/size/active-content controls, antivirus, immutable versions, signed expiring access, retention and legal hold |
| Extraction     | Docling/Paddle local OCR, optional Qwen/vLLM; bounded schema output, no tools or prompt execution; model failure allows manual work      |
| Review         | Document/page/cell provenance, confidence/method/version, approval actor, corrections, superseded-version comparison                     |
| Imports        | Column mapping and row errors for ledgers, suppliers, payroll, assets, revenue; 1,000-row case exercise                                  |
| Validation     | Entity/period/age/standalone eligibility, source reconciliation, WPS, supplier expiry, exports/exclusions; sourced exceptions            |
| Calculation    | Versioned exact-decimal formula, official workbook parity fixtures, immutable run and formula trace, two approvals                       |
| Planning       | Separate next-period scenario, deterministic deltas and sourced numerical opportunity rules; no historical rewriting                     |
| CB             | Timestamped official directory, explicit company consent, invitations, assignments, queries, lockable snapshot                           |
| Handoff        | Approved official workbook, bilingual PDF reports, JSON and ZIP evidence/hash index; external MoIAT link                                 |
| Certificates   | Issued file and metadata, provenance, verification state, expiry notifications; no platform issuance                                     |
| Administration | Reviewed resource/version register, two-person activation, outbox notifications, audit search and support elevation                      |
| Quality        | EN/AR RTL, keyboard/axe, typed contracts, integration/security/E2E, Docker startup, tested restore, legal drafts                         |

## State contract

DRAFT → COLLECTING → EXTRACTION_REVIEW → VALIDATION → COMPANY_REVIEW → READY_TO_SHARE → CB_REVIEW → READY_FOR_OFFICIAL_PLATFORM → OFFICIAL_PROCESS_IN_PROGRESS → CERTIFIED.

RETURNED, WITHDRAWN and EXPIRED have explicit allowed edges. Mutation must check permission, version and preconditions in the same transaction and append a timestamped event. CERTIFIED requires independently verified official certificate provenance; storing unverified metadata does not transition the case.

## Formula gate

`national_icv_sep_2025_v1` is DISABLED. Retrieve and hash the correct official workbook; document dates, applicability and redistribution permission. Build reference fixtures using that workbook. Confirm exact parity including caps, denominator edge cases and rounding. Obtain practitioner review and two independent authorised approvals. Until every gate passes, return a conflict, show no numerical score/delta, allow preliminary preparation only, and label exports accordingly. AI cannot change any active rule or compute a trusted score.

## Delivery phases

0. Foundation: monorepo, design tokens, contracts, auth skeleton, infrastructure, ADRs.
1. Persistent company/case/evidence: tenant controls, checklist, uploads, versions, source viewer, audit.
2. Extraction/imports: approved structured inputs and mapping.
3. Validation/calculation: official fixture parity and traceable runs.
4. Planning/company approval: separate scenarios and signed immutable snapshots.
5. CB collaboration: verified directory, consent, assignment, queries, preparation outcome.
6. Handoff/hardening: exports/vault, bilingual accessibility, tests, backup, docs and demo.

Maintain IMPLEMENTATION_STATUS.md with evidence and blockers. Keep runnable vertical slices. Never mark a feature done from a mock, hard-coded result or an untested integration. The first implementation demonstrates a manual preparation path and remains short of the full must-have scope.
