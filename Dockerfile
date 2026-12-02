# syntax=docker/dockerfile:1

# The digest is of the multi-platform index (amd64 and arm64), not of one platform manifest.
ARG BUN_IMAGE=oven/bun:1.4.4-debian@sha256:93d5032fe06d163427822dc1598f420363759bb18155c9cc90eb1be05a64a19e

FROM ${BUN_IMAGE} AS web-builder
WORKDIR /app

COPY package.json bun.lock bunfig.toml tsconfig.base.json tsconfig.json ./
COPY apps ./apps
COPY packages ./packages

RUN bun install --frozen-lockfile --ignore-scripts \
  && bun run --cwd apps/web build

FROM ${BUN_IMAGE} AS deps
WORKDIR /app

COPY package.json bun.lock bunfig.toml ./
COPY apps ./apps
COPY packages ./packages

RUN bun install --frozen-lockfile --production --ignore-scripts \
  && rm -rf \
    apps/*/test \
    packages/*/test \
    packages/testing \
    apps/web/src \
    apps/web/test \
    apps/web/e2e \
    apps/web/node_modules \
    apps/web/playwright.config.ts \
    apps/web/vite.config.ts \
    apps/web/vitest.config.ts \
    apps/web/index.html \
    apps/web/scripts

FROM ${BUN_IMAGE} AS runtime

LABEL org.opencontainers.image.title="dopusk" \
  org.opencontainers.image.description="Access that is requested, approved, granted and revoked on time" \
  org.opencontainers.image.source="https://github.com/Nottoad/dopusk" \
  org.opencontainers.image.licenses="Apache-2.0"

WORKDIR /app

ENV NODE_ENV=production \
  DOPUSK_PORT=3000 \
  DOPUSK_HOST=0.0.0.0 \
  DOPUSK_STATIC_DIR=/app/apps/web/dist

COPY --from=deps /app/package.json /app/bunfig.toml ./
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/apps ./apps
COPY --from=deps /app/packages ./packages
COPY --from=web-builder /app/apps/web/dist ./apps/web/dist

RUN printf '#!/bin/sh\nexec bun run /app/apps/cli/src/main.ts "$@"\n' > /usr/local/bin/dopusk \
  && chmod 0755 /usr/local/bin/dopusk \
  && chmod -R a+rX /app

EXPOSE 3000

USER bun

ENTRYPOINT ["dopusk"]
CMD ["api"]
