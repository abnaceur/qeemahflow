FROM node:22-alpine AS base
RUN apk upgrade --no-cache && apk add --no-cache openssl ca-certificates libc6-compat && corepack enable
ENV NEXT_TELEMETRY_DISABLED=1 TURBO_TELEMETRY_DISABLED=1
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json
COPY packages/contracts/package.json ./packages/contracts/package.json
COPY packages/rules/package.json ./packages/rules/package.json
COPY packages/ui/package.json ./packages/ui/package.json
COPY packages/i18n/package.json ./packages/i18n/package.json
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm db:generate
FROM base AS api
RUN rm -rf /root/.cache/node /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn*
EXPOSE 4110
CMD ["sh", "/app/infra/compose/api-entrypoint.sh"]
FROM base AS web
RUN API_INTERNAL_URL=http://api:4110 pnpm --filter @qeemah/web build
RUN rm -rf /root/.cache/node /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn*
WORKDIR /app/apps/web
EXPOSE 3000
CMD ["node", "node_modules/next/dist/bin/next", "start", "-p", "3000"]
