# ADR 001 — Monorepo and original bilingual design

Accepted for initial POC, 2026-09-09. Use pnpm/Turbo with Next.js, NestJS and shared TypeScript/Zod contracts. PostgreSQL/Prisma persists the domain; FastAPI hosts local document adapters. Prisma 6.19.3 and TypeScript 5.9 are compatibility pins, not claims to latest major versions; review upgrades with migration testing. Resolved dependency versions are in pnpm-lock.yaml.

Create original SVG/CSS and self-host licensed fonts. Design references: https://designsystem.dubai.ae/foundations/usability-guidelines and https://designsystem.dubai.ae/. Adopt predictable service navigation, explicit steps and clear feedback; do not copy government marks or layouts. No externally fetched images/fonts or production telemetry are required at runtime.

Tradeoff: the initial app uses a composed client workspace with URL view state and shared shell. Split into domain route modules as features grow; retain central localisation contracts and permissions.
