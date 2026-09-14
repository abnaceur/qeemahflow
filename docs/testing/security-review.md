# Container and dependency review

Reviewed 2026-09-09 for the exact local POC topology. Trivy 0.74.0, current vulnerability databases. The reports retain raw findings; no global ignore file suppresses results. This is a dependency/applicability review, not a penetration-test certificate.

| Runtime                          | High/critical scan result | Assessment                                                                           |
| -------------------------------- | ------------------------- | ------------------------------------------------------------------------------------ |
| API and web, Alpine              | 0 each                    | Runtime package managers/caches removed after build; lockfile dependencies preserved |
| CPU OCR worker, Alpine           | 0                         | Patched Python packages and current system OCR/PDF libraries                         |
| PostgreSQL 16 runtime filesystem | 0                         | Alpine packages updated; Go gosu replaced by C su-exec executable                    |
| Redis 7.4                        | 0                         | Current pulled image                                                                 |
| ClamAV 1.4                       | 0                         | Current pulled image                                                                 |
| Mailpit 1.31.1                   | 0                         | Replaces outdated 1.27                                                               |
| SeaweedFS 4.46                   | 1 high                    | xDS-specific gRPC path is not used; see below                                        |
| Keycloak 26.7.3                  | 3 raw findings            | Two inactive configurations and one rejected CVE record; see below                   |

## Finding applicability

**SeaweedFS / CVE-2026-84445.** The advisory requires a server built with `xds.NewGRPCServer`. The pinned SeaweedFS factory uses ordinary `grpc.NewServer` in `weed/pb/grpc_client_server.go:207`; this mini deployment does not enable xDS. Classified not affected by this execution path, not dependency-patched. Reassess on upgrade. [Maintainer advisory](https://github.com/grpc/grpc-go/security/advisories/GHSA-2v4p-qf9q-27wj), [pinned server source](https://github.com/seaweedfs/seaweedfs/blob/4.46/weed/pb/grpc_client_server.go#L183).

**Keycloak / CVE-2026-75595.** Netty's issue requires per-SNI TLS contexts to enforce mutual TLS, with a permissive fallback context. This local Keycloak uses HTTP development mode on loopback/private Compose networking and has no SNI/mTLS routing or client-certificate authentication configuration. Classified not affected in this topology. Upgrade Netty/Keycloak before adopting an affected production TLS topology. [Maintainer advisory](https://github.com/netty/netty/security/advisories/GHSA-c4c3-7fpv-j4q5).

**Keycloak / CVE-2025-59250.** The packaged SQL Server JDBC driver is not used: local identity persistence is H2, and no SQL Server connection is configured. Classified not affected by the configured database path. Production migration should use reviewed supported drivers. [Microsoft release notes](https://learn.microsoft.com/en-us/sql/connect/jdbc/release-notes-for-the-jdbc-driver?view=sql-server-ver17).

**Keycloak / CVE-2026-22020.** The scanner and Red Hat's current CVE API both describe this identifier as rejected by its owning CNA. The vendor record retains some affected-package entries but does not list the installed OpenJDK package in those entries. Classified as a rejected/stale mapping, not proof of an OpenJDK patch. Recheck vendor data on the next image refresh. [Red Hat CVE data](https://access.redhat.com/hydra/rest/securitydata/cve/CVE-2026-22020.json).

**PostgreSQL image-cache artefact.** The image scan retained 22 Go standard-library entries for the removed gosu executable after replacement. Exporting the actual final runtime filesystem and scanning it independently yields zero high/critical findings and no Go binary. `container-postgres-rootfs.json` is the runtime verification; `container-postgres-patched.json` preserves the contradictory raw image result. ADR 005 records the replacement and evidence.

Application package audits also report zero known vulnerabilities (`javascript-audit.json`, `python-audit.json`). The POC gate has no identified actionable high/critical issue in the reviewed local configuration. This conclusion is invalid if service exposure, TLS/SNI, database drivers, model adapters or images change without reassessment. Production legal/practitioner/hosting gates remain in `IMPLEMENTATION_STATUS.md`.
