import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoPipe, translateSignal } from '@jsverse/transloco';
import { AUDIT_EVENT_TYPE, type AuditRecord } from '@taube-bot/audit/contracts';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { SelectRow } from '@taube-bot/shared/ui';
import { formatDateTime } from '@taube-bot/shared/util';
import { injectFormatSettings } from './format-settings';
import { provideVaultTexts } from './i18n/vault-texts';
import { VaultApi } from './vault-api';
import { VaultStatus } from './status';
import { auditParams } from './entry-form';

function chatTarget(event: AuditRecord) {
  if (event.type === 'unknown' || !event.agentId || !event.link) return null;
  const query =
    event.link.kind === 'subagent'
      ? { subagent: event.link.taubeSessionId }
      : { request: event.link.turnId };
  return { agent: event.agentId, query };
}
function details(event: AuditRecord) {
  if (event.type === 'unknown') return event.storedType;
  return JSON.stringify(event.payload, null, 2);
}
const types = Object.values(AUDIT_EVENT_TYPE);

@Component({
  selector: 'ta-audit-page',
  providers: [provideVaultTexts(), VaultApi],
  imports: [TranslocoPipe, SelectRow, HlmButton, RouterLink, VaultStatus],
  templateUrl: './audit-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuditPage {
  protected readonly serverArea = { area: 'server' };
  protected readonly api = inject(VaultApi);
  protected readonly entry = inject(ActivatedRoute).snapshot.queryParamMap.get('entry') ?? '';
  private readonly format = injectFormatSettings();
  protected readonly agent = signal('');
  protected readonly type = signal('');
  private readonly all = translateSignal('all');
  private readonly labels = translateSignal(types.map((type) => 'events.' + type));
  protected readonly agents = computed(() => [
    { label: this.all(), value: '', description: '' },
    ...this.api.agents().map((a) => ({ label: a.name, value: a.id, description: a.id })),
  ]);
  protected readonly events = computed(() => [
    { label: this.all(), value: '', description: '' },
    ...types.map((value, i) => ({ label: this.labels()[i] ?? value, value, description: '' })),
  ]);
  private readonly records = signal<AuditRecord[]>([]);
  protected readonly rows = computed(() =>
    this.records().map((event) => ({
      event,
      label: 'vault.events.' + event.type,
      at: formatDateTime(event.at, this.format()),
      target: chatTarget(event),
      details: details(event),
      session: event.type === 'unknown' ? null : event.taubeSessionId,
    })),
  );
  protected readonly next = signal<string | null>(null);
  constructor() {
    this.load();
  }
  protected load(cursor = '') {
    if (!cursor) {
      this.records.set([]);
      this.next.set(null);
    }
    void this.api.run(async () => {
      if (!this.api.agents().length) await this.api.loadAgents();
      const page = await this.api.audit(
        auditParams({ cursor, agentId: this.agent(), type: this.type(), vaultEntryId: this.entry }),
      );
      this.records.update((rows) => [...rows, ...page.events]);
      this.next.set(page.nextCursor);
    });
  }
}
