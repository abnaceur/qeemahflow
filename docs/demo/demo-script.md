# Synthetic POC demonstration

1. Open localhost:3000 and choose Amal Hassan. Toggle Arabic and inspect the dashboard, original branding and independent-platform notice.
2. Create a legal entity and reporting-period case. Review company profile and conditional requirements. Each licence/entity has its own case.
3. Upload `fixtures/synthetic/financial-fields.csv`; wait for ClamAV and parsing. Review source coordinates and approve fields. This is synthetic mapped evidence, not an actual audited statement.
4. In Imports & evidence, upload a CSV/XLSX ledger, map account/amount columns, inspect row-level errors, save a mapping template and approve the import. Source-page previews support PDF/images; versions compare without overwriting originals.
5. Run validation. Resolve the deliberately mismatched cost total with a sourced correction, review missing evidence and eligibility checks, and rerun. No score is invented while national rules await practitioner review.
6. Open Future planning and save next-period assumptions, budget and timing. Numeric comparisons require an active verified baseline; present-period evidence remains unchanged.
7. In Company review, lock a preparation snapshot. Switch to Sara Mansour for independent approval, then Layla for the declaration. The creator cannot approve their own package.
8. Grant explicit preliminary case access to fictional Horizon Assurance. Switch to Yousef Ali. His Certifying body workspace lists shared company cases; open Review invitation, accept the invitation, inspect evidence, raise a query, receive the company response and resolve it. Mark preparation review complete; this does not issue a certificate or bypass the formula gate.
9. Download indexed evidence ZIP, bilingual PDF and working-paper XLSX. Inspect source hashes and unresolved issues. Official workbook export requires an active reviewed workbook/formula and a signed matching snapshot.
10. In Controls, record official-platform milestones. Upload a synthetic issued-file example and record metadata; it remains company-reported until an authorised reviewer records external verification. Never describe a demo file as an actual issued certificate.
11. Revoke the engagement and confirm CB access/downloads fail. Demonstrate legal hold, withdrawal and cancellation of a retention request.
12. Open Team to manage roles and private invitations. Open Notifications to inspect case events and per-user read receipts. No external recipient is contacted by the demo.
13. Register a new account using the real local identity link. Complete email verification in Mailpit and TOTP setup, then acknowledge the POC conditions. The new account receives its own empty company workspace, isolated from the seeded company.
14. Choose a platform administrator. Inspect draft directory and national-rule resources, actual source hashes and eight workbook fixtures. Fixture tests pass; activation refuses missing practitioner/workbook approvals. Two distinct eligible reviewers are required for publication.

Use `pnpm test:e2e` for repeatable company/CB/identity/security/Arabic scenarios. All seeded personas, uploaded fixtures and acceptance data are fictional. The authoritative external certification step remains at https://icv.moiat.gov.ae.
