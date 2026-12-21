// Docker healthcheck of the server (spec §14.3): the app port answers /api/health with 200.
// A failed migration answers 503, so the container shows as unhealthy.
const port = process.env['PORT'] ?? '8080';
const response = await fetch(`http://127.0.0.1:${port}/api/health`).catch(() => undefined);
process.exit(response?.ok === true ? 0 : 1);
