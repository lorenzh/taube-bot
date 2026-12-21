// Docker healthcheck of the launcher (spec §14.3): `GET /host` with the shared
// secret answers 200 only when the launcher runs and reaches Docker.
const secretsDir = process.env['TAUBE_BOT_SECRETS'] ?? '/etc/taube-bot/secrets';
const port = process.env['PORT'] ?? '9000';
const secret = (await Bun.file(`${secretsDir}/launcher.secret`).text()).trim();
const response = await fetch(`http://127.0.0.1:${port}/host`, {
  headers: { Authorization: `Bearer ${secret}` },
}).catch(() => undefined);
process.exit(response?.ok === true ? 0 : 1);
