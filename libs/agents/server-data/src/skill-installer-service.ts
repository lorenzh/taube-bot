import {
  SkillHit,
  SkillSource as source,
  SkillCommit as ref,
} from '@taube-bot/agents/contracts/skills';
import { chmodSync, rmSync } from 'node:fs';
import * as z from 'zod';
import { assertPublicText } from './skill-installer-files';
import { runJob } from './skill-installer-job';

const job = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('search'), query: z.string().trim().min(1).max(128) }),
  z.strictObject({ action: z.literal('inspect'), source, ref: ref.optional() }),
  z.strictObject({ action: z.literal('download'), source, ref, name: SkillHit.shape.name }),
]);

export function parseJob(value: unknown) {
  const request = job.parse(value);
  for (const value of Object.values(request)) if (value) assertPublicText(value);
  return request;
}

const entry = z.object({ source, skillId: SkillHit.shape.name, name: SkillHit.shape.description });
export function searchResults(data: unknown) {
  const { skills } = z.object({ skills: z.array(z.unknown()).max(100) }).parse(data);
  const hits: SkillHit[] = [];
  for (const item of skills) {
    const parsed = entry.safeParse(item);
    if (!parsed.success) continue;
    const { source, skillId: name, name: description } = parsed.data;
    for (const value of Object.values(parsed.data)) assertPublicText(value);
    hits.push({ source, name, description, ref: '' });
    if (hits.length === 20) break;
  }
  return hits;
}

async function search(query: string) {
  const url = new URL('https://skills.sh/api/search');
  url.searchParams.set('q', query);
  url.searchParams.set('limit', '20');
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(8000) });
  if (!response.ok || !response.body) throw new Error('Catalog unavailable');
  const body: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > 262144) throw new Error('Catalog response too large');
    body.push(chunk);
  }
  return searchResults(JSON.parse(Buffer.concat(body).toString('utf8')));
}

let busy = false;
export async function handle(request: Request) {
  const path = new URL(request.url).pathname;
  if (request.method === 'GET' && path === '/health') return new Response('ok');
  if (request.method !== 'POST' || path !== '/jobs') return new Response(null, { status: 404 });
  if (busy) return new Response(null, { status: 429 });
  busy = true;
  try {
    const operation = parseJob(await request.json());
    const result =
      operation.action === 'search'
        ? await search(operation.query)
        : await runJob(
            operation.source,
            operation.ref,
            operation.action === 'download' ? operation.name : undefined,
          );
    return Response.json(result);
  } catch {
    return new Response(null, { status: 422 });
  } finally {
    busy = false;
  }
}

if (import.meta.main) {
  const unix = '/run/skills/installer.sock';
  rmSync(unix, { force: true });
  Bun.serve({ unix, maxRequestBodySize: 2048, idleTimeout: 55, fetch: handle });
  chmodSync(unix, 0o600);
}
