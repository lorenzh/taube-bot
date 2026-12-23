# Build at the repository root with docker compose build skills.
FROM oven/bun:1.5.0-debian@sha256:5093ee12bc622d7a9bff71ead39a6f248e68d4161646ed6a208daa9464464709 AS build
WORKDIR /src
COPY package.json bun.lock bunfig.toml ./
COPY patches/ ./patches/
RUN bun install --frozen-lockfile
COPY tsconfig*.json ./
COPY libs ./libs
RUN bun build libs/agents/server-data/src/skill-installer-service.ts --target=bun --outfile /out/installer.js

FROM node:24.19.0-trixie-slim@sha256:ab3eebe934147fee049b5eb83c570f68c849a13c930bdfa482de99fcdfa3b3de
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && install -d -o 10001 -g 10001 -m 0700 /run/skills
WORKDIR /opt/skills
RUN npm install --ignore-scripts --no-audit --no-fund --save-exact skills@1.12.2
COPY --from=build /usr/local/bin/bun /usr/local/bin/bun
COPY --from=build /out/installer.js /app/installer.js
COPY images/skills/healthcheck.ts /app/healthcheck.ts
USER 10001:10001
CMD ["bun", "/app/installer.js"]
