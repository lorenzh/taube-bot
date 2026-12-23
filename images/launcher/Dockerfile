# Launcher image: the only service with the Docker socket (spec §8.1).
# Build context is the repository root: docker compose build launcher
# Base images are pinned by version and by the digest of their multi-arch index
# (linux/amd64 and linux/arm64); update both together.

FROM oven/bun:1.5.0-debian@sha256:5093ee12bc622d7a9bff71ead39a6f248e68d4161646ed6a208daa9464464709 AS build
WORKDIR /src
COPY package.json bun.lock bunfig.toml ./
COPY patches/ ./patches/
RUN bun install --frozen-lockfile
COPY . .
RUN bun build apps/launcher/src/main.ts --target=bun --outfile /out/launcher.js

FROM oven/bun:1.5.0-slim@sha256:87bb0c95059d336a4f0eeb75385e4035a6027e7323ac0d91587c2fa83e44123d
WORKDIR /app
COPY --from=build /out/launcher.js ./launcher.js
COPY images/launcher/healthcheck.ts ./healthcheck.ts
# Root without capabilities (compose drops them all): it owns the Docker socket
# without depending on the host's docker group ID, and access to the socket is
# root on the host either way. DATA is mounted read-only.
USER 0:0
EXPOSE 9000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD ["bun", "/app/healthcheck.ts"]
CMD ["bun", "/app/launcher.js"]
