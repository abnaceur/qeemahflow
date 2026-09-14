# ICV business integrity implementation — 10 September 2026

## Implemented controls

- Approved schedule imports derive decimal-exact scoring inputs, with import ID, worksheet and contributing row references retained on every derived field. Rejection/supersession invalidates these fields. Derived values cannot be edited manually; corrections require a reviewed re-import. Old fields and calculation runs remain historical records.
- Service procurement separates excluded costs and weights local supplier claims. Manufacturing uses a separate eligibility schedule, not service procurement. Payroll derives nationality cost totals and unique employee counts. Assets use gross less accumulated depreciation and require explicit prior-year net values. Revenue separates supported exports from domestic sales/reexports.
- These aggregation conventions are **preparation conventions subject to practitioner review**, not automatic proof that a cost, employee, asset or export qualifies under MoIAT rules. Employee headcount methodology, manufacturing eligibility, exemptions, related-party procurement and other case-specific treatments must be checked in the attached eligibility matrix.
- Production national calculations, scenarios and demo estimates share finite/nonnegative/integer/cross-total/bonus validation. Scenarios require a current baseline. The generic arithmetic engine remains independently testable and is not treated as an official rule set.
- Imports reject invalid payroll months/reporting periods, inconsistent employee nationality, nonfinite supplier scores, missing positive-score certificate references, ambiguous boolean classifications, invalid depreciation/prior-year values and unsupported manufacturing/export claims.
- An assigned CB must attest the scanned eligibility matrix for the current case version before national calculation readiness. It covers procurement/manufacturing, employees, assets, exports, ITTI/sustainability, exclusions/reconciliation and profile exceptions. Company waivers alone no longer satisfy required evidence; CB attestation must explicitly include each proposed waiver. Later case edits invalidate the attestation.
- Formula selection is period-aware. Superseded approved rules remain available for historical periods; withdrawn rules block use rather than silently falling back. Workbook withdrawal also withdraws dependent formulas. National activation requires practitioner attribution, approved matching workbook, complete unique cell mappings and at least eight reviewed fixtures.
- Official-template export rejects missing mappings and formula-cell overwrites. Mapped amounts are numeric, and Excel is instructed to recalculate. The worker **does not evaluate Excel formulas**; an exported workbook is not a newly verified/cached official score.
- Company and assigned-CB certificate upload/registration are supported. Verification requires the named issuing CB, a clean certificate, separate clean verification evidence, an HTTPS verification URL and explicit confirmation of printed details. URLs are recorded as human-reviewed references, not automatically authenticated by the application.
- Certificates have pending/current/superseded/revoked states and explicit replacement links; a database partial unique index allows one current certificate per case. Expiry processing rechecks the current record under the tenant lock. Superseded certificates cannot expire the case. Revocation does not reinstate an older certificate automatically.
- Existing external certificate imports remain vault records. They do not certify an unfinished application workflow. Workflow certificate verification requires a certification-ready signed/CB-reviewed package, resolved queries and recorded external submission progress. Vault imports cannot replace workflow certificates or vice versa.
- Administration displays configuration and regulatory release gates. Public contracts include certificate verification/revocation, resource revocation and eligibility attestation.

## Operator workflow

1. Upload the financial schedules; map and review them. Resolve duplicate manually entered input keys if schedule-derived values now replace those entries.
2. Complete the [blank practitioner matrix](../templates/icv-eligibility-review.md), then upload it under **Evidence → Practitioner eligibility matrix**. Share preliminary access with the selected CB and have the CB accept.
3. The CB reviews the matrix and proposed waivers under **Case controls → Practitioner eligibility review**. Make corrections before attestation; a locked package must first be returned.
4. Activate only genuinely approved regulatory workbook/formula resources. Validate, calculate, obtain independent company review/signature, then complete CB review.
5. Complete the official external process separately and record its reference. Under **Certificates**, upload the actual issued file and separate verification evidence; register it as workflow completion or an existing external vault record.
6. The issuing CB verifies under **Case controls**. Select the current certificate when registering a replacement. Revocation requires an explicit reason/reference. For a new reporting period, create a new case; do not overwrite the previous period.

## Release limitations

No practitioner approval, MoIAT API agreement/credentials, production hosting configuration, legal approval or security acceptance was supplied by this implementation. No official submission or certificate issuance is fabricated. The supported integration remains documented manual external handover. Full government-system automation requires a documented authorised interface and separate integration acceptance.

Before customer release: independently review the eligibility conventions and formula/workbook mappings; exercise both company types, exceptions, renewal, expired/revoked certificates and cross-tenant denial with an authorised practitioner; complete production configuration, legal/security review, backup/restore and load testing. UI pagination does not replace database pagination for all nested case payloads; further scale testing/optimisation remains necessary.

## Verification

Final execution: `pnpm check` passed typechecking, lint and **44 unit tests**. `pnpm test:e2e` passed **20 journeys** in 3.3 minutes. The worker-image test `docker compose exec -T ai-worker python - < tests/worker-business-integrity.py` passed numeric cell mapping, recalculation flags, formula preservation and five unsafe-mapping rejections. The API/web/worker images were rebuilt, the local services restarted, and Prisma confirmed all eight migrations are applied. `git diff --check` passed.

Regression coverage includes shared input bounds, import derivation and rejection/supersession provenance, historical resource selection, formula activation gates, CB upload, verification-proof requirements, preparation-only certification denial, vault verification without case certification, replacement, revocation, future issue-date rejection and current-certificate-only expiry processing.

The first extended journey required an explicit ledger selection after additional certificate uploads. A legacy certificate fixture using a 2030 issue date was updated to assert rejection before recording a past-issued certificate. The final full suite passed after those test updates; production guards were not relaxed.

Production preflight remains intentionally failing: the running local API passes only **1 of 11** production configuration checks. This is a local POC verification result, not production release acceptance.
