#!/bin/sh
set -eu

if [ "${RUN_MIGRATIONS:-false}" = "true" ]; then
  node node_modules/prisma/build/index.js migrate deploy
fi

if [ "${SEED_SYNTHETIC_DATA:-false}" = "true" ]; then
  if [ "${DEMO_MODE:-false}" != "true" ]; then
    echo "Synthetic seed requires DEMO_MODE=true" >&2
    exit 1
  fi
  node node_modules/tsx/dist/cli.mjs prisma/seed.ts
fi

exec node node_modules/tsx/dist/cli.mjs apps/api/src/main.ts
