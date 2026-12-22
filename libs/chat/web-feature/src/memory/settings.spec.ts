import { setBackend } from './settings';
import type { ContextSettings } from '@taube-bot/chat/contracts';
const defaults: ContextSettings = {
  enabled: true,
  backend: 'local',
  model: 'extractive',
  effort: 'default',
  window: 3,
  budget: 1200,
  retentionDays: 30,
};
it('never silently selects a provider model and resets effort on a backend switch', () => {
  const next = setBackend(defaults, 'ollama');
  expect(next.model).toBe('');
  expect(setBackend({ ...next, model: 'example', effort: 'high' }, 'local')).toEqual(defaults);
});
