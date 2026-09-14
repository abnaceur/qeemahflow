# ADR 003 — Verified browser identity and explicit synthetic demo mode

Keycloak supplies registration, verified email, password recovery and TOTP. Browser login uses the authorization-code flow with PKCE S256, state cookie, one-use persisted challenge and ID-token nonce/issuer/audience validation. Application sessions are random HttpOnly cookies stored as digests. Roles come from persisted workspace membership, not self-selected token claims. The real registration/email/TOTP/provisioning journey is exercised with Playwright and local Mailpit.

Invitations expire, bind to the invited verified email, support revocation and create membership on acceptance. Users can switch only between active memberships with the same identity subject. Last-owner/CB-administrator protection and session revocation apply to membership updates. A new registered identity receives its own isolated company workspace.

The fictional persona selector remains a clearly labelled local demo convenience, gated by DEMO_MODE and ALLOW_SYNTHETIC_DEMO. Disable it for real data. Keycloak is now part of the default local Compose stack, using a persistent development volume and Mailpit. It runs at localhost:28888 to avoid existing services. Its start-dev/H2 setup is for the POC; production requires a hardened identity deployment, TLS and an external database.
