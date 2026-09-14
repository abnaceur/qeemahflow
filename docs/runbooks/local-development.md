# Local development

Follow root README. `scripts/local-env.py` refuses to overwrite an existing encryption key. Host API must run from the root; Next proxies to localhost:4110. Use `docker compose ps` and `docker compose logs --tail 50 SERVICE` for diagnostics. ClamAV needs signatures before uploads can pass. Failed scanner/parser jobs remain inaccessible; retry after resolving service health. Use synthetic documents only.

Tests create synthetic entities and do not delete existing rows. The synthetic seed is idempotent and never overwrites current cases. Regenerate Prisma after schema changes; create a reviewed migration rather than db push. Run pnpm check, build and test:e2e before marking a feature done. pnpm format standardises the source.
