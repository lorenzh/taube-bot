# Agent image (spec §10.3): Debian, tini, the Taube CLI, Claude Code, Codex and
# Grok with their ACP adapters, Bun, the start script and taube-bot-setup.
# Built on the host only, never pulled: docker compose build agent
# Build context is the repository root, so the `ta` stage can build apps/ta.
# Base images are pinned by version and by the digest of their multi-arch index
# (linux/amd64 and linux/arm64); update both together.

FROM oven/bun:1.5.0-debian@sha256:5093ee12bc622d7a9bff71ead39a6f248e68d4161646ed6a208daa9464464709 AS bun

# ---------------------------------------------------------------------------
# `ta` (spec §4.1): one binary built for the platform of this build (linux/arm64 on
# the host, linux/amd64 elsewhere). It needs no runtime in the image.
# ---------------------------------------------------------------------------
FROM bun AS ta
WORKDIR /src
ENV NX_DAEMON=false NX_NO_CLOUD=true NX_TUI=false CI=true
COPY package.json bun.lock bunfig.toml ./
COPY patches/ ./patches/
RUN bun install --frozen-lockfile
COPY . .
RUN bun build apps/ta/src/main.ts --compile --outfile /out/ta \
 && bun build apps/ta/src/desktop/main.ts --compile --outfile /out/taube-live

FROM rust:1.100.1-bookworm@sha256:ee8a3230f0354f37138a93947f3e75893448215e160623e125340aa2da114b1d AS computer
WORKDIR /driver
COPY images/agent/computer/ ./
RUN cargo test --release --locked && cargo build --release --locked

FROM node:24.19.0-trixie-slim@sha256:ab3eebe934147fee049b5eb83c570f68c849a13c930bdfa482de99fcdfa3b3de AS chrome
# Use Google's signed stable repository only for the build. Extract the browser
# without running package scripts or installing an updater in the agent image.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl gpg gpg-agent \
 && curl -fsSL https://dl.google.com/linux/linux_signing_key.pub -o /tmp/google.asc \
 && gpg --batch --import /tmp/google.asc \
 && gpg --batch --export EB4C1BFD4F042F6DDDCCEC917721F63BD38B4796 > /etc/apt/keyrings/chrome.gpg \
 && echo 'deb [signed-by=/etc/apt/keyrings/chrome.gpg] https://dl.google.com/linux/chrome/deb/ stable main' >/etc/apt/sources.list.d/chrome.list \
 && apt-get update --error-on=any \
 && apt-get download google-chrome-stable \
 && dpkg-deb -x google-chrome-stable_*.deb /package \
 && rm -f /package/opt/google/chrome/chrome-sandbox \
 && test -f /package/opt/google/chrome/product_logo_48.png

FROM node:24.19.0-trixie-slim@sha256:ab3eebe934147fee049b5eb83c570f68c849a13c930bdfa482de99fcdfa3b3de

# Versions of the CLIs and adapters (spec §10.3). Change one, then rebuild with
# `docker compose build agent`; the launcher recreates each agent container on its
# next start because the image ID changed (spec §3.3, §14.2).
ARG TAUBE_VERSION=0.9.0
ARG CLAUDE_CODE_VERSION=2.1.353
ARG CLAUDE_AGENT_ACP_VERSION=0.118.1
# codex-acp 2.15.0 depends on @openai/codex ^0.177.4; Taube points it at this `codex`.
ARG CODEX_VERSION=0.177.4
ARG CODEX_ACP_VERSION=2.15.0
ARG GROK_VERSION=1.0.116

RUN apt-get update \
 && apt-get install --yes --no-install-recommends \
      tini ca-certificates git openssh-client curl jq ripgrep procps less unzip \
      tigervnc-standalone-server x11-utils dbus-daemon xfwm4 xfdesktop4 xfce4-panel xfce4-settings \
      xfce4-terminal thunar mousepad adwaita-icon-theme librsvg2-common fonts-dejavu-core fonts-liberation \
      libasound2t64 libgbm1 libnss3 libvulkan1 libxkbcommon0 libcups2t64 xdg-utils wmctrl desktop-file-utils \
 && rm -rf /var/lib/apt/lists/*

# On-demand desktop (apps/ta README, "Desktop and browser"): Xvnc, XFCE and Google Chrome
# run as taube-desktop, never as root, so the browser cannot read /root or
# /run/taube-bot. root is in the group to reach the 0660 sockets in /run/taube-live
# without CAP_DAC_OVERRIDE. Nothing listens on TCP; VNC and CDP are UNIX sockets.
RUN groupadd --system --gid 1500 taube-desktop \
 && useradd --system --uid 1500 --gid taube-desktop --home-dir /home/taube-desktop \
      --create-home --shell /usr/sbin/nologin taube-desktop \
 && usermod --append --groups taube-desktop root \
 && chmod 0700 /home/taube-desktop \
 && install -d -o taube-desktop -g taube-desktop -m 0750 /run/taube-live \
 && install -d -m 1777 /tmp/.X11-unix

COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
RUN ln -s /usr/local/bin/bun /usr/local/bin/bunx

# Global installs land in /usr/local, outside the mounted /root, so a container
# recreated from a new image gets the new versions (spec §10.3, U4).
ENV NPM_CONFIG_UPDATE_NOTIFIER=false \
    NPM_CONFIG_FUND=false \
    DISABLE_AUTOUPDATER=1 \
    TAUBE_BOT_API=http://server:8081
RUN npm install --global --no-audit \
      "@losoft/taube@${TAUBE_VERSION}" \
      "@anthropic-ai/claude-code@${CLAUDE_CODE_VERSION}" \
      "@agentclientprotocol/claude-agent-acp@${CLAUDE_AGENT_ACP_VERSION}" \
      "@openai/codex@${CODEX_VERSION}" \
      "@agentclientprotocol/codex-acp@${CODEX_ACP_VERSION}" \
      "@xai-official/grok@${GROK_VERSION}" \
 && npm cache clean --force \
 && taube --version && claude --version && codex --version && grok --version

COPY --from=chrome /package/opt/google/chrome/ /usr/lib/taube-chrome/
RUN mkdir -p /usr/local/lib/taube-bot /usr/share/pixmaps \
 && ln -s /usr/lib/taube-chrome/chrome /usr/local/lib/taube-bot/browser \
 && ln -s /usr/lib/taube-chrome/product_logo_48.png /usr/share/pixmaps/taube-browser.png \
 && /usr/local/lib/taube-bot/browser --version

# Keep each display private and supply a panel layout before first startup.
COPY apps/web/public/icons/taube-bot-192.png /usr/share/backgrounds/taube-bot.png
COPY --chown=1500:1500 images/agent/xfce/ /home/taube-desktop/.config/
COPY --chown=1500:1500 images/agent/desktop/xfce4-desktop.xml /home/taube-desktop/.config/xfce4/xfconf/xfce-perchannel-xml/
RUN p=xfce4/xfconf/xfce-perchannel-xml/xfce4-panel.xml \
 && mkdir -p "/etc/xdg/$(dirname "$p")" \
 && sed 's/<channel name="xfce4-panel"/<channel locked="taube-desktop" name="xfce4-panel"/' "/home/taube-desktop/.config/$p" > "/etc/xdg/$p" \
 && install -d -o taube-desktop -g taube-desktop -m 0700 /home/taube-desktop/Desktop \
 && dbus-uuidgen --ensure=/etc/machine-id

COPY images/agent/desktop/taube-browser.desktop /usr/share/applications/taube-browser.desktop
COPY images/agent/desktop/taube-browser-helper.desktop /usr/share/xfce4/helpers/taube-browser.desktop
RUN update-desktop-database /usr/share/applications
COPY --chmod=0755 images/agent/taube-browser /usr/local/bin/taube-browser
COPY --from=ta /out/ta /usr/local/bin/ta
COPY --from=ta /out/taube-live /usr/local/bin/taube-live
COPY --from=computer /driver/target/release/taube-computer /usr/local/bin/taube-computer

COPY images/agent/taube-bot-start images/agent/taube-bot-setup /usr/local/bin/
COPY images/agent/link-skills.mjs /usr/local/lib/taube-bot/link-skills.mjs
COPY images/agent/live-terminal.mjs /usr/local/lib/taube-bot/live-terminal.mjs
COPY images/agent/running-sessions.mjs /usr/local/lib/taube-bot/running-sessions.mjs
RUN mkdir -p /opt/taube-skills && chmod 0755 /usr/local/bin/taube-bot-start /usr/local/bin/taube-bot-setup

# Agents are root in their own container (spec §1); the launcher alone creates
# containers from this image, without capabilities or the Docker socket.
WORKDIR /workspace
# tini is PID 1 and reaps detached Taube workers (spec §2.2, §10.2, U10). The
# launcher also sets `--init`; `-s` keeps tini reaping as a subreaper under it.
ENTRYPOINT ["/usr/bin/tini", "-s", "--"]
# Login containers replace this with `sleep infinity` (launcher template).
CMD ["taube-bot-start"]
