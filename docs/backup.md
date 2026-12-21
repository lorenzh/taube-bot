# Nightly backup and restore

The server runs one backup at 03:17 server time each day while it is online. Server settings show the outcome since startup and the next planned attempt in the display time zone. A failed run triggers a push for subscribed devices. The next attempt is the following night. A stopped server cannot alert.

## Storage

The server writes a mode 0600 archive named `nightly-<UTC milliseconds>.tar` under `DATA/backup`. A separate volume mounted there must support private permissions and hard links. Check free space for seven days of archives plus a staging archive and database snapshot. Copy archives off host to protected storage.

- The SQLite snapshot uses `VACUUM INTO` and restores directly to `db/taube-bot.sqlite`. It includes authentication material and encrypted Vault data.
- The archive includes existing workspaces, homes, global instructions and CLI credentials. Cache folders named `.cache` and dependency folders named `node_modules` are excluded. Symlinks are archived as links. Files can change during the run, so schedule heavy writes outside the backup window.
- Protect archives like credentials. Secure `vault.key` and `launcher.secret` separately. Neither is included. Losing the original Vault key prevents recovery of encrypted values.
- Only completed nightly archives at least seven days old are removed after a successful run. Pre-migration copies are separate. After a power loss, inspect any private staging directories starting with `.nightly-` while the service is stopped.

## Restore to a clean host

1. Follow [host setup](host-setup.md) for Docker, the repository, nginx and networks. Use the same application version as the backup first. Keep services stopped.
2. Restore both original secrets to the host secret directory with the documented owners and modes. Select a trusted archive from protected storage and verify it against the off-host copy.
3. Choose an empty DATA directory. Preserve numeric ownership, including root-owned agent files. The commands below assume the default path and an absolute archive path in `ARCHIVE`. Use a new directory if the destination already contains files.

```sh
set -eu
DATA=/srv/taube-bot
sudo install -d -o 10001 -g 10001 -m 0755 "$DATA"
test -z "$(sudo find "$DATA" -mindepth 1 -maxdepth 1 -print -quit)"
sudo tar --numeric-owner --same-owner -xpf "${ARCHIVE:?Select a trusted archive}" -C "$DATA"
sudo test -s "$DATA/db/taube-bot.sqlite"
```

4. Complete any missing bind source directories from host setup. Build with `docker compose build`, start with `docker compose up -d` and check `docker compose ps`. The server opens the snapshot and applies pending migrations. Agent containers are created on demand.
5. Sign in and verify agents, chat history, routines and a Vault operation using a synthetic entry. Confirm the next backup time. Keep the original archive and prior installation available until verification succeeds.
