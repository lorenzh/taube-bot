# Host setup

Taube Bot runs on one Linux host (linux/arm64 or linux/amd64) with Docker. `docker-compose.yml` in the repository root runs three services, `server`, `launcher` and `skills`, and builds the agent image. nginx is not part of it: it runs in its own container, terminates TLS and forwards to the server.

> **Status:** the images and the Compose file exist, but much of the server is still being built. The repository checks these files only statically (`bun nx test deploy-checks`); every step below runs on a real Docker host. Use the [checklist](#checklist) to verify a host.

## Requirements

- A Linux host with Docker Engine 25 or newer and the Docker Compose v2 plugin (`docker compose version`).
- An nginx container with TLS for your domain, for example `bot.example.com`.
- Git, `openssl` and about 10 GB free disk for images and data.
- The user ID `10001` and group ID `10001` free for the server (the server image runs as `10001:10001`).

## 1. Get the repository

```sh
git clone https://github.com/lorenzh/taube-bot.git
cd taube-bot
```

## 2. Create the secrets

The secrets live outside `DATA` and outside every backup (spec §3.1). Keep a copy of both files in a safe place: without `vault.key` the vault cannot be read.

```sh
sudo install -d -m 0755 /etc/taube-bot/secrets
# Shared secret of server and launcher, at least 32 characters.
openssl rand -hex 32 | sudo tee /etc/taube-bot/secrets/launcher.secret >/dev/null
# Key of the vault and the Claude token.
openssl rand -hex 32 | sudo tee /etc/taube-bot/secrets/vault.key >/dev/null
# The server (10001) reads both; the launcher (root without capabilities) reads launcher.secret as its owner.
sudo chown root:10001 /etc/taube-bot/secrets/launcher.secret
sudo chmod 0440 /etc/taube-bot/secrets/launcher.secret
sudo chown 10001:10001 /etc/taube-bot/secrets/vault.key
sudo chmod 0400 /etc/taube-bot/secrets/vault.key
```

Compose hands them to the containers as secrets under `/run/secrets`: the server gets both, the launcher only `launcher.secret`.

## 3. Create DATA

All data lives in one host directory, `DATA`, by default `/srv/taube-bot`. The server creates `db/`, `backup/`, `workspaces/`, `homes/`, `skills/` and `trash/` itself; create the rest, because Docker does not create bind sources:

```sh
sudo install -d -o 10001 -g 10001 -m 0755 /srv/taube-bot /srv/taube-bot/global
sudo install -d -m 0755 /srv/taube-bot/cred /srv/taube-bot/cred/codex /srv/taube-bot/cred/grok
```

`DATA` and everything in it must be real directories, not symlinks: the launcher refuses a bind source with a symlink in its path below `DATA`.

## 4. Settings

Create `.env` beside `docker-compose.yml`:

```sh
PUBLIC_ORIGIN=https://bot.example.com
# Optional:
# TAUBE_BOT_DATA=/srv/taube-bot
# EDGE_SUBNET=172.30.0.0/24
# AGENT_SUBNET=172.31.0.0/24
```

| Variable         | Default          | Meaning                                                                                        |
| ---------------- | ---------------- | ---------------------------------------------------------------------------------------------- |
| `PUBLIC_ORIGIN`  | none, required   | Public origin of the app, without a path                                                       |
| `TAUBE_BOT_DATA` | `/srv/taube-bot` | `DATA` on the host; the server sees it at `/data`, the launcher read-only at this same path    |
| `EDGE_SUBNET`    | `172.30.0.0/24`  | Subnet of the network `edge`; change it only when it collides with another network on the host |
| `AGENT_SUBNET`   | `172.31.0.0/24`  | Subnet of the network `agents`; the server accepts agent API requests only from it             |

Compose passes the subnets both to the networks and to the server, so they always match. The server always runs with `NODE_ENV=production`.

## 5. Build the images

All four project images are built on the host. Docker builds them for the host's own architecture.

```sh
docker compose build server launcher skills
docker compose build agent
```

The agent image (`taube-bot/agent:current`) holds the Taube CLI, Claude Code, Codex and Grok with their ACP adapters, in the versions pinned as build arguments in `images/agent/Dockerfile`. The build needs no backend login. The launcher starts agent and login containers from it on demand; Compose never runs it.

To update the agent image (spec §14.2), keep the old one as `previous` first:

```sh
docker tag taube-bot/agent:current taube-bot/agent:previous
docker compose build agent
```

Each agent container is recreated from the new image at its next start. To roll back, tag `previous` as `current` again.

See [Live workspace](live-workspace.md#settings-and-operation) for the Landlock requirement, terminal smoke test and WebSocket paths.

## 6. Connect nginx

Compose creates the network `edge` with exactly that name. Attach the nginx container to it, either in nginx's own Compose file:

```yaml
services:
  nginx:
    networks: [edge]
networks:
  edge:
    external: true
```

or once by hand: `docker network connect edge <nginx-container>`. nginx then reaches the server as `server:8080`. Forward only `/`, `/api` and `/ws` there; never the agent port 8081 or the launcher.

```nginx
location / {
    proxy_pass http://server:8080;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    # WebSockets on /ws and /api/live/<agent>/{terminal,desktop}
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection $connection_upgrade;
    proxy_read_timeout 1h;
}
```

The server already sends the Content Security Policy and two more security headers with every file of the web app (`TAUBE_BOT_WEB`), and `apps/web/src/index.html` carries the policy as a `<meta>` as well. nginx need not add them, but adding them to the `location /` block also covers answers nginx makes itself, such as its own error pages; the browser applies two identical policies as one. A test (`tools/workspace-rules`) keeps the first line equal to the policy of the code:

```nginx
add_header Content-Security-Policy "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; require-trusted-types-for 'script'; trusted-types taube-bot-markdown angular angular#bundler dompurify default; frame-ancestors 'none'" always;
add_header X-Content-Type-Options "nosniff" always;
add_header Referrer-Policy "no-referrer" always;
```

The policy allows no inline script, no script or image from another server (embedded `data:` images are allowed) and no `eval`, and (`require-trusted-types-for 'script'`) lets only the named Trusted Types policies write HTML or script addresses into the page. Styles keep `'unsafe-inline'`, because Angular inserts the styles of its components at run time and a static host cannot send a nonce per response. If you put another origin in front (a CDN), keep the policy as it is and let that origin pass these headers through.

`$connection_upgrade` needs the usual `map $http_upgrade $connection_upgrade { default upgrade; '' close; }` in the `http` block. The network exists after the first `docker compose up` (step 7); connect nginx after it.

## 7. Start

```sh
docker compose up -d
docker compose ps
```

All three services should become `healthy` within a minute. The server answers `GET /api/health`; the launcher's healthcheck calls its API with the shared secret, which also checks that it reaches Docker.

The skills installer checks its private Unix socket at `/run/skills/installer.sock`. For a selective deployment, start it with `docker compose up -d --wait --no-deps skills` before recreating the server. Only these two services mount the `skills-api` volume. The installer has its own bridge network for outbound HTTPS and receives no host directories, backend credentials or Docker socket.

Search terms go to skills.sh. Use public keywords only. The installer fetches public GitHub repositories with Git, checks the exact commit for downloads and stages the selected skill with the image's pinned `npx --offline skills`. Each job has a fresh temporary directory. Concurrent jobs are rejected while the installer is busy. Bundles must contain at most 100 UTF-8 files of up to 128 KiB each and 512 KiB combined. Hidden files, links and common credential patterns are rejected. Review all files and instructions before approving a skill. These checks cannot identify every secret or unsafe instruction.

For the first login, open `PUBLIC_ORIGIN` and register a passkey with the setup token. The server logs it at start while no passkey exists (`docker compose logs server`); `docker compose exec server taube-bot-admin setup-token` prints a fresh one.

Update server, launcher and skills with `docker compose build server launcher skills && docker compose up -d`. The server backs up the database before it migrates.

Good to know:

- `pull_policy: build` makes every `docker compose up` rebuild all three service images; with an unchanged checkout this comes from the build cache and takes seconds.
- `docker compose down` fails to remove the network `edge` while nginx is attached. Run `docker network disconnect edge <nginx-container>` first, or use `docker compose stop`.
- The server runs as user 10001 with the file capabilities `DAC_OVERRIDE`, `DAC_READ_SEARCH` and `FOWNER`, because agents are root in their containers and leave files only root may read. It mounts all of `DATA` read-write, with `cred` read-only.
- Agent containers can reach the server's app port 8080 and each other on the network `agents`; the app still requires a login.

## Install Taube Bot on a device

Open the public HTTPS address in Chrome. When the browser offers installation, choose **Settings → This device → Install app** and confirm the browser dialog. The browser may also offer installation from its menu. An installed copy opens in its own window at the agent list or sign-in page.

If the installation option is missing, verify that the proxy serves `/manifest.webmanifest`, `/icons/` assets and `/ngsw-worker.js` from the same origin. The manifest must return JSON and the icons must return PNG files. The app caches its shell. Chat and agent operations still require the server.

## Health and outages

Inspect all three services with `docker compose ps`. Docker probes every 30 seconds with a
five-second timeout and marks a service unhealthy after three consecutive failures
outside its startup grace period. A failing launcher does not take down the server's
health endpoint. An unhealthy status alone does not restart a container.

With a valid launcher secret and a migrated database, the server also checks
`GET /host` on the launcher over the internal network. It starts after 30 seconds,
bounds each request to 30 seconds and waits 30 seconds after each result before
checking again. The first failure logs `launcher health check failed` with an error
code and triggers one push to devices subscribed to errors. A successful response
logs `launcher recovered` and arms the next alert. Restarting the server resets
this state. Push delivery is best effort.

- **Launcher alert:** Check the launcher container, its connection to Docker and
  the shared secret mount on both services. Keep the Docker socket exclusive to
  the launcher. Inspect logs locally and keep credentials and setup tokens private.
- **No alert:** Check the device's notification permission and error subscription.
  A missing or unreadable launcher secret prevents the monitor from starting;
  check the server startup logs. A stopped server cannot send alerts. Monitor
  `GET /api/health` independently from outside the stack.
- **Isolated smoke test:** In a disposable deployment with synthetic data,
  stop the launcher with `docker compose stop launcher`. Verify one failure log,
  a healthy server and no repeat alerts across multiple probes. Run
  `docker compose start launcher`, wait for the recovery log, then confirm
  that both services are healthy again. Avoid this test during active work.

## Checklist

Everything here is manual on the host; the repository cannot run Docker.

| Check                                                                                                                                 | How                                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Manual on the host: all four images build on linux/arm64 and linux/amd64                                                              | `docker compose build server launcher skills`, `docker compose build agent`                                              |
| Manual on the host: the agent image builds without logins (spec §10.3)                                                                | fresh host, `docker compose build agent`                                                                                 |
| Manual on the host: `taube`, `claude`, `codex`, `grok`, `codex-acp`, `claude-agent-acp`, `bun` and `tini` exist in the agent image    | `docker run --rm taube-bot/agent:current sh -c 'command -v taube claude codex grok codex-acp claude-agent-acp bun tini'` |
| Manual on the host: Taube finds the adapters on the `PATH` with `--installed-only` (U4)                                               | in an agent container after a login: `taube surfaces codex --models`                                                     |
| Manual on the host: server, launcher and skills are `healthy`                                                                         | `docker compose ps`                                                                                                      |
| Manual on the host: the server container has no Docker socket and no Docker client (spec §1.1)                                        | `docker compose exec server sh -c 'ls /var/run/docker.sock; command -v docker'` fails twice                              |
| Manual on the host: the server runs as `10001` with only `DAC_OVERRIDE`, `DAC_READ_SEARCH` and `FOWNER`                               | `docker compose exec server id`; `grep CapEff /proc/1/status` shows `000000000000000e`                                   |
| Manual on the host: the launcher sees `DATA` read-only at its host path                                                               | `docker compose exec launcher touch /srv/taube-bot/x` fails with a read-only error                                       |
| Manual on the host: the launcher reads the socket and `DATA` without capabilities                                                     | `ensure` of an agent succeeds (the server's launcher client, or the launcher API by hand)                                |
| Manual on the host: an agent container is on the network `agents` and reaches the server's agent API on port 8081                     | `docker network inspect agents`; `curl http://server:8081` from an agent container                                       |
| Manual on the host: the app is reachable through nginx at `PUBLIC_ORIGIN`, the agent API (8081) and the launcher (9000) are not       | browser; `curl https://bot.example.com:8081` fails                                                                       |
| Manual on the host: tini runs in agent containers and reaps detached Taube workers (U10)                                              | `docker exec agent-<id> ps -ef` shows no zombies after a detached dispatch ends                                          |
| Manual on the host: `taube-bot-start` writes `init-done` to `/run/taube-bot/phases.jsonl`                                             | `docker exec agent-<id> cat /run/taube-bot/phases.jsonl`                                                                 |
| Manual on the host: the server reads and deletes the 0600 files that root in agent containers creates in workspaces, homes and `cred` | log in a backend, run a backup, delete an agent and empty the trash                                                      |

The server container uses Europe/Berlin by default. Set `TZ` in the Compose environment to another IANA zone before starting it to change the wall time for routine schedules. On a time zone change the server replans future occurrences.

See [nightly backups and restore](backup.md) for storage requirements and recovery on an empty host.
