import { readFileSync } from 'node:fs';
import * as z from 'zod';

const schema = z.object({
  desktop: z.boolean(),
  browser: z.boolean(),
  computer: z.boolean().default(false),
  takeover: z.boolean(),
  resolution: z.enum(['1280x800', '1600x900', '1920x1080']),
  idleMinutes: z.int().min(1).max(60),
});
const initial = schema.parse({
  desktop: true,
  browser: false,
  takeover: true,
  resolution: '1280x800',
  idleMinutes: 10,
});
const disabled = { ...initial, desktop: false, takeover: false };
const geometry = {
  '1280x800': { width: 1280, height: 800 },
  '1600x900': { width: 1600, height: 900 },
  '1920x1080': { width: 1920, height: 1080 },
};
export function readPolicy(read = () => readFileSync('/opt/taube-skills/live.json', 'utf8')) {
  try {
    return schema.parse(JSON.parse(read()));
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return initial;
    return disabled;
  }
}
export function requireBrowser(policy = readPolicy()) {
  if (!policy.desktop || !policy.browser) throw Error('desktop.browser-disabled');
  return { geometry: geometry[policy.resolution], idleMinutes: policy.idleMinutes };
}

export function requireComputer(policy = readPolicy()) {
  if (!policy.desktop || !policy.computer) throw Error('desktop.computer-disabled');
  return { geometry: geometry[policy.resolution], idleMinutes: policy.idleMinutes };
}
