import { it, expect } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { callSummaryProvider } from './ollama';

it('rejects long, slow or redirected provider responses and recovers for the next request', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'summary-'));
  const unix = join(folder, 'test.sock');
  let mode = 'large';
  const server = Bun.serve({
    unix,
    async fetch() {
      if (mode === 'large') return Response.json({ message: '€'.repeat(100000) });
      if (mode === 'slow') await Bun.sleep(200);
      if (mode === 'redirect') return Response.redirect('http://localhost/api/tags');
      return Response.json({ models: [] });
    },
  });
  try {
    for (mode of ['large', 'slow', 'redirect']) {
      await expect(
        callSummaryProvider('tags', undefined, { unix, timeout: mode === 'slow' ? 20 : 1500 }),
      ).rejects.toThrow();
    }
    mode = 'ok';
    expect(await callSummaryProvider('tags', undefined, { unix, timeout: 1500 })).toEqual({
      models: [],
    });
  } finally {
    await server.stop(true);
    rmSync(folder, { recursive: true, force: true });
  }
});
