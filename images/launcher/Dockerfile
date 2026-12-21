# Launcher image: the only service with the Docker socket (spec §8.1).
# Build context is the repository root: docker compose build launcher
# Base images are pinned by version and by the digest of their multi-arch index
# (linux/amd64 and linux/arm64); update both together.

FROM oven/bun:1.4.4-debian@sha256:93d5032fe06d163427822dc1598f420363759bb18155c9cc90eb1be05a64a19e AS build
WORKDIR /src
COPY package.json bun.lock bunfig.toml ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun build apps/launcher/src/main.ts --target=bun --outfile /out/launcher.js

FROM oven/bun:1.4.4-slim@sha256:1846adf22496bd711036aae8be147e57bdebbaea2e5264e3e0b5af1db187d9a4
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
