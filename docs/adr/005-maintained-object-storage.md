# ADR 005: Maintained S3 storage and patched infrastructure

Date: 2026-09-09. Accepted for the local POC.

The original MinIO community repository is archived and its September 2025 image contains known issues without a maintained community binary release. Use SeaweedFS 4.46's S3 API in single-process mini mode. This preserves the build contract's S3 interface and application-level AES-256-GCM encryption. Admin UI, WebDAV, Iceberg, Lance and master telemetry are disabled. Only the authenticated S3 port is published on loopback; other listeners remain private to the Compose network.

Existing encrypted objects were copied byte-for-byte and read back for comparison. The original MinIO volume remains untouched under the opt-in `legacy-minio` profile on alternate ports. An encrypted pre-migration archive is retained outside Git. No application record or encryption key was changed. See `docs/testing/storage-migration.json` and the backup/restore report.

PostgreSQL remains major version 16. The pinned current Alpine base receives package security updates during the image build. Its redundant Go-built gosu helper is replaced by the Alpine C su-exec package; the upstream entrypoint is unchanged. Keycloak was upgraded to 26.7.3 after a stopped-volume backup.

Primary sources:

- https://github.com/minio/minio
- https://github.com/minio/minio/security/advisories/GHSA-hv4r-mvr4-25vw
- https://github.com/seaweedfs/seaweedfs/releases/tag/4.46
- https://github.com/keycloak/keycloak/releases/tag/26.7.3

The SeaweedFS scanner finding CVE-2026-84445 applies to gRPC xDS servers created with `xds.NewGRPCServer()`. Inspection of the pinned 4.46 server factory confirms ordinary `grpc.NewServer(options...)` at `weed/pb/grpc_client_server.go:207`. No xDS server is configured by this deployment. Record this as not affected for this execution path, not as a patched dependency; reassess every upgrade. The raw finding remains in the scan report.

Sources for this applicability decision:

- https://github.com/grpc/grpc-go/security/advisories/GHSA-2v4p-qf9q-27wj
- https://github.com/seaweedfs/seaweedfs/blob/4.46/weed/pb/grpc_client_server.go#L183

This local topology is not a highly available production storage cluster. Production deployment requires separate service credentials, private network policy, TLS and managed backup/key custody.

The Trivy image-layer cache retained a superseded Go gosu finding even after the final image replaced that path with the 14 KB C executable. A separate exported-runtime-filesystem scan finds no high/critical issue (`container-postgres-rootfs.json`). The raw image result is retained for transparency; use the actual runtime filesystem report for this replacement, and rescan on upgrades.

Application and worker images use current Alpine bases with security package updates. Runtime npm/Corepack/Yarn caches are removed after dependency installation/build; application lockfile dependencies remain. This removes unused build-tool vulnerabilities from the serving images.
