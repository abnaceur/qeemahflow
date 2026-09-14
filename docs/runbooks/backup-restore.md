# Coordinated encrypted backup and isolated restore

Run from the repository root with the local Compose project and its `.env`:

```sh
pnpm exec tsx scripts/backup-local.ts
pnpm exec tsx scripts/restore-check.ts .cache/backups/qeemah-TIMESTAMP.qfb
```

The backup pauses this project's web/API/worker/identity/object-store services, dumps PostgreSQL, archives SeaweedFS and Keycloak's persistent data, hashes the contents, and encrypts the complete archive with AES-256-GCM. It restarts the paused services in `finally`. Keep EVIDENCE_ENCRYPTION_KEY separately in a protected recovery store; the archive deliberately excludes `.env`. Losing the key makes both documents and backups unrecoverable. The local example supports up to 512 MB in memory; use streaming storage snapshots for larger deployments.

The restore check authenticates/decrypts the archive and verifies its manifest. It creates a uniquely named separate PostgreSQL database and S3 volume/container on a randomly assigned loopback port, restores data, checks the complete audit hash chain and decrypts/hashes up to 20 evidence objects, then removes only those temporary resources. It never overwrites the working database or object volume. Keycloak's archived volume checksum is checked and a separate restored identity container must boot the saved realm successfully. Legacy MinIO archives are also supported for migration recovery.

Backups and temporary plaintext staging are ignored by Git and restricted to the local owner. Successful exercises are recorded in `docs/testing/backup-restore-report.json`. Production RPO/RTO, independent backup key management, regional replication and retention must be agreed before a real pilot.
