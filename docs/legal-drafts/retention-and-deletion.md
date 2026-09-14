# Records Retention and Secure Deletion Policy

**Draft for review by UAE-qualified legal counsel. Not legal advice. Not approved for customer acceptance.**

Working product: QeemahFlow. Operator: [full legal name], licence [number], address [registered address]. Effective date: [date]. Contact: [email/contact].

Policy owner: [role]. Approved date/review interval: [dates]. Apply minimisation to source evidence, derived fields, audit events, queries, session records and backups. Retention must reflect applicable company, professional and legal duties confirmed by counsel.

| Category                          | Trigger                        | Retention             | Owner            |
| --------------------------------- | ------------------------------ | --------------------- | ---------------- |
| Source/derived financial evidence | Case closure or engagement end | [period]              | [controller]     |
| CB workpapers/downloads           | Engagement end                 | [professional period] | [CB]             |
| Consent/query records             | Access expiry/engagement end   | [period]              | [owner]          |
| Audit metadata                    | Event date                     | [period]              | [security/legal] |
| Sessions                          | Expiry                         | [cleanup window]      | [identity owner] |
| Backups                           | Snapshot                       | [rotation period]     | [operations]     |

A deletion request verifies authority, scope and legal holds; records approval and expected completion; removes authorised live objects/derivatives; expires caches; schedules backup expiry; and emits a non-sensitive tombstone. Active legal holds suspend normal erasure with documented reason and access restrictions. Inform the requestor of exceptions and recourse.

Current POC has no automated deletion, legal-hold or retention scheduler. Do not claim compliance with this policy until the workflow, backups and deletion verification are implemented and tested.
