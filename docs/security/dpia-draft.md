# Data protection impact assessment — draft for review

Controller: [legal entity]. DPO/contact: [contact]. Processing: sensitive business financial evidence and potentially employee personal data for ICV preparation, human review and authorised CB collaboration. Necessity: collect only fields needed for the chosen requirement and minimise payroll identity data.

Risks: inappropriate demo access, cross-tenant disclosure, accidental over-sharing, incorrect extracted data, long retention, cross-border subprocessors and government-affiliation misunderstanding. Current controls are described in threat-model.md. Residual risks remain high for production until production hosting/key custody, access governance, legal retention decisions and practitioner/model validation are approved. Local OIDC/MFA, legal holds, retention requests and human review are implemented and tested; these controls do not complete the legal assessment.

Decisions required: controller/processor roles, legal basis and notices, geographic hosting/backup regions, permitted CB purposes, retention and legal holds, data subject handling, actual subprocessor list, international transfer assessment, incident contacts and approval owner. Consultation and sign-off: [privacy adviser], [security owner], [authorised practitioner], [date]. Do not treat this draft as a completed assessment.
