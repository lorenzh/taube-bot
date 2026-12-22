import type { PushSubscription, PushTopics } from '@taube-bot/push/contracts';
import { AGENT_ID_PATTERN, type RequestId, type AgentId } from '@taube-bot/shared/contracts';

export type PushEvent =
  | { kind: 'finished'; agentId: AgentId; agentName: string; requestId?: RequestId }
  | { kind: 'proposal' | 'vault'; agentId: AgentId; agentName: string }
  | {
      kind: 'routine' | 'notify';
      requestId?: RequestId;
      agentId: AgentId;
      agentName: string;
      text: string;
    }
  | { kind: 'backupFailed' | 'launcherFailed' }
  | { kind: 'loginExpired'; agentId: AgentId; agentName: string; backend: string }
  | { kind: 'startFailed'; agentId?: AgentId; agentName: string; cause: string };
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
// Only a single slug may follow /agents/. Names and message bodies are display text.
function destination(event: PushEvent) {
  if (!('agentName' in event)) return '/settings?area=server';
  if (!event.agentId) return '/logins';
  if (!AGENT_ID_PATTERN.test(event.agentId)) return '/';
  const path = '/agents/' + event.agentId;
  if (
    (event.kind === 'finished' || event.kind === 'routine') &&
    event.requestId &&
    /^[a-zA-Z0-9-]{1,100}$/.test(event.requestId)
  )
    return path + '?request=' + event.requestId;
  return path;
}

const MAX_TEXT = 100;
export function notification(event: PushEvent, device: PushSubscription) {
  if (!device.topics[topics[event.kind]]) return undefined;
  const title = 'agentName' in event ? event.agentName : 'Taube Bot';
  const body = Array.from(text(event, device.formats.language === 'en').slice(0, MAX_TEXT * 2))
    .slice(0, MAX_TEXT)
    .join('');
  const action = { operation: 'navigateLastFocusedOrOpen', url: destination(event) };
  const icon = '/icons/taube-bot-192.png';
  const badge = '/icons/taube-bot-badge-96.png';
  return {
    notification: { title, body, icon, badge, data: { onActionClick: { default: action } } },
  };
}
