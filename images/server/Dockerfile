# Server image: builds the web app and the server, serves both on the app port.
# Build context is the repository root: docker compose build server
# Base images are pinned by version and by the digest of their multi-arch index
# (linux/amd64 and linux/arm64); update both together.

FROM oven/bun:1.4.4-debian@sha256:93d5032fe06d163427822dc1598f420363759bb18155c9cc90eb1be05a64a19e AS build
WORKDIR /src
ENV NX_DAEMON=false NX_NO_CLOUD=true NX_TUI=false CI=true
COPY package.json bun.lock bunfig.toml ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun nx build web --skip-nx-cache \
 && bun build apps/server/src/main.ts --target=bun --outfile /out/server.js \
 && bun build apps/server/src/admin.ts --target=bun --outfile /out/admin.js

FROM oven/bun:1.4.4-slim@sha256:1846adf22496bd711036aae8be147e57bdebbaea2e5264e3e0b5af1db187d9a4
RUN groupadd --system --gid 10001 taube-bot \
 && useradd --system --uid 10001 --gid 10001 --no-create-home --home-dir /nonexistent taube-bot
WORKDIR /app
COPY --from=build /out/server.js /out/admin.js ./
# Recovery CLI (spec §11.4): docker compose exec server taube-bot-admin setup-token
RUN printf '#!/bin/sh\nexec bun /app/admin.js "$@"\n' > /usr/local/bin/taube-bot-admin \
 && chmod 0755 /usr/local/bin/taube-bot-admin
COPY --from=build /src/dist/apps/web/browser ./web
COPY migrations ./migrations
COPY images/server/healthcheck.ts ./healthcheck.ts
ENV NODE_ENV=production \
    TAUBE_BOT_MIGRATIONS=/app/migrations \
    TAUBE_BOT_WEB=/app/web
USER 10001:10001
EXPOSE 8080 8081
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 CMD ["bun", "/app/healthcheck.ts"]
CMD ["bun", "/app/server.js"]
