# Incident response — draft

Owner: [security lead]; contacts: [incident channel], [legal/privacy contact], [hosting contact]. Do not invent notification deadlines; counsel must confirm applicable requirements.

1. Preserve logs, incident times and affected resource IDs without copying raw financial records unnecessarily.
2. Contain access: revoke affected sessions/grants, disable demo or integration endpoints, isolate worker/API if needed. Preserve evidence/key custody.
3. Determine affected tenants/documents, entry point and event history; verify audit hashes and object integrity.
4. Coordinate notification decisions with the company controller and counsel under the approved agreements.
5. Recover from verified backups, rotate compromised secrets, test isolation and document corrections.
6. Record root cause, scope, communication decisions and follow-up owners. Resume only after the security owner approves.
