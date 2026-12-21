import type { PushSubscription, PushTopics } from '@taube-bot/push/contracts';

export type PushEvent =
  | { kind: 'finished' | 'proposal' | 'vault'; agentName: string }
  | { kind: 'routine' | 'notify'; agentName: string; text: string }
  | { kind: 'backupFailed' | 'launcherFailed' }
  | { kind: 'loginExpired'; agentName: string; backend: string }
  | { kind: 'startFailed'; agentName: string; cause: string };
export type PushNotify = (event: PushEvent) => void;
const topics: Record<PushEvent['kind'], keyof PushTopics> = {
  finished: 'finished',
  notify: 'finished',
  proposal: 'approvals',
  vault: 'approvals',
  routine: 'routines',
  backupFailed: 'errors',
  launcherFailed: 'errors',
  loginExpired: 'logins',
  startFailed: 'errors',
};
const messages = {
  finished: ['Agent fertig', 'Agent finished'],
  proposal: ['Vorschlag wartet', 'Proposal pending'],
  vault: ['Vault-Anfrage wartet', 'Vault request pending'],
  backupFailed: ['Backup fehlgeschlagen', 'Backup failed'],
  launcherFailed: ['Launcher nicht erreichbar', 'Launcher unreachable'],
} as const;
const causes: Record<string, [string, string]> = {
  container: ['Container', 'container'],
  'container-exited': ['Container beendet', 'container exited'],
  memory: ['Speicher', 'memory'],
  'taube-config': ['Taube-Konfiguration', 'Taube configuration'],
  'setup-agent': ['Agent-Setup', 'agent setup'],
  'setup-global': ['Globales Setup', 'global setup'],
  'login-missing': ['Login fehlt', 'missing login'],
  'session-mode-missing': ['Session-Modus fehlt', 'missing session mode'],
};
function text(event: PushEvent, en: boolean): string {
  if ('text' in event) return event.text;
  if (event.kind === 'loginExpired')
    return en ? `Login for ${event.backend} expired` : `Login für ${event.backend} abgelaufen`;
  if (event.kind === 'startFailed') {
    const cause = causes[event.cause]?.[en ? 1 : 0] ?? event.cause;
    return en ? `Failed to start: ${cause}` : `Start fehlgeschlagen: ${cause}`;
  }
  return messages[event.kind][en ? 1 : 0];
}
const MAX_TEXT = 100;
export function notification(event: PushEvent, device: PushSubscription) {
  if (!device.topics[topics[event.kind]]) return undefined;
  const title = 'agentName' in event ? event.agentName : 'Taube Bot';
  const body = Array.from(text(event, device.formats.language === 'en').slice(0, MAX_TEXT * 2))
    .slice(0, MAX_TEXT)
    .join('');
  return { notification: { title, body } };
}
