# ADR 002 — Durable extraction jobs and event delivery

PostgreSQL owns document/job status and the transactional outbox. Redis/BullMQ dispatches extraction by durable job ID with one local worker, bounded attempts, leases and restart recovery. A database compare-and-set claims each queued job. The dependency-free polling fallback remains available when REDIS_URL is intentionally unset.

Queued jobs can be cancelled before processing. Active parsing runs in a disposable Python subprocess with memory/CPU/wall-time limits. Parsing failures retain the original and route the item to an explicit failed/manual-review path; the company can upload a replacement or retry. Original versions and reviewed values are never silently overwritten.

Outbox events create idempotent in-app notifications. Read receipts are per membership. Certificate expiry checks and deferred deletion run on the lifecycle timer, with case-level hold/retention checks. Email digests use the verified member address and contain no financial values. Local Mailpit captures messages; external delivery requires configuration.
