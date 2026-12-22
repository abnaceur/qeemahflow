# Controlled source register

> The source edition uses fictional directory contacts, reserved example email addresses and no personal phone numbers. Recorded page checksums refer to the original references only.

Retrieved 2026-09-09. Discovery is not practitioner approval; newer publications may exist. Never auto-activate a changed resource.

| Resource                                          | Source                                                                                                              | Retrieval / verification                                                                                                             |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Supplier Certification Guidelines, SEP 2025       | https://moiat.gov.ae/-/media/site/moiat/programs/icv-formula/icv-supplier-certification-guidelines-sep-2025-v1.ashx | Downloaded PDF, 30 pages. SHA-256 `5fd841bdd42ae9f91f798c4c617396c8fe711b0fa3f0df0f9a55fa3e514a246f`. Practitioner approval pending. |
| Formula resources                                 | https://moiat.gov.ae/en/programs/icv-formula                                                                        | Initial browser fetch timed out. Workbook not acquired or hashed.                                                                    |
| Supplier template location referenced by guidance | https://moiat.gov.ae/en/icv/information-for-suppliers                                                               | Fetch unavailable; manual acquisition required.                                                                                      |
| Authorised CB directory                           | https://moiat.gov.ae/en/open-data/national-icv                                                                      | Public page located; no verified CB dataset imported. Demo CB is fictional.                                                          |
| Official platform                                 | https://icv.moiat.gov.ae                                                                                            | External handoff link only. No account access, scraping or automation.                                                               |
| Dubai usability reference                         | https://designsystem.dubai.ae/foundations/usability-guidelines                                                      | Reviewed for navigation, clear labels, status feedback and accessible forms. Original visual implementation.                         |

The downloaded PDF remains in ignored `.cache/sources`; do not redistribute official templates without confirming permission. Reference facts reviewed: CB certification responsibility, company/period evidence correspondence, external bidding/engagement workflow. These observations support product boundaries; the full eligibility/formula implementation remains disabled.

Source changes must record publisher, URL, language, content hash, publication/effective dates, retrieval time, supersession, reviewer and approval. Database-controlled resource lifecycle and scheduled change detection are pending.

## Updated retrieval — 9 September 2026

- Official workbook: https://moiat.gov.ae/-/media/site/moiat/programs/icv-formula/icv-template-sep-2025-v1.ashx ; SHA-256 `7eac85d3f342e952ba595ddc3efee73a560d35dfa24b244a96ecb7f726feda90`. Successfully retrieved after the formula page became available. Local copy excluded from Git. Eight arithmetic parity fixtures pass; practitioner review pending.
- Official CB directory: https://moiat.gov.ae/en/open-data/national-icv and its public `?search=&page=2` page. Twenty-five body names/contact entries retrieved. Page hashes and the factual snapshot are in `cb-directory-snapshot.json`. Seeded as a draft requiring independent review; the product does not present a draft as a reviewed directory.
- Keycloak browser flow: https://www.keycloak.org/securing-apps/oidc-layers . Implemented authorization code with PKCE, nonce/state checks, verified email, local TOTP registration and persistent subject-based membership. Production UAE Pass remains outside this integration.
