import { BackupStatus } from './backup-status';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  type OnDestroy,
  type OnInit,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  agentBudgetMib,
  IDLE_MINUTES,
  MEMORY_PER_CONTAINER_MIB,
} from '@taube-bot/runtime/contracts/settings';
import { suggestedTaubeSessions } from '@taube-bot/settings/contracts';
import { FormatSettingsStore } from '@taube-bot/settings/web-data-access/formats';
import {
  PushSettings,
  ServerSettingsLive,
  ServerSettingsStore,
} from '@taube-bot/settings/web-data-access/server';
import { NumberRow } from '@taube-bot/settings/web-ui';
import { ErrorMessagePipe } from '@taube-bot/shared/i18n';
import { SelectRow } from '@taube-bot/shared/ui';
import { formatNumber } from '@taube-bot/shared/util';
import { provideSettingsTexts } from '../i18n/settings-texts';
import {
  maxRunningLimit,
  memoryChoicesMib,
  memoryOption,
  type MemoryNote,
  toGib,
} from '../lib/memory-choices';

/** Memory below this shows the hint about fewer sub-agents (spec §8.4). */
const COMFORTABLE_MEMORY_MIB = 3072;
/** At most one decimal: memory comes in halves of a GiB. */
const GIB_DIGITS = { maximumFractionDigits: 1 } as const;

/**
 * "Server" (spec §11.3, E72, E76): the idle time, the number of running containers and the
 * memory per container. They are stored on the server and apply to all devices; a change of any
 * device shows up here at once (`settings.changed`). Without a connection the rows are
 * read-only. The page that places this section also places the account sections.
 */
@Component({
  selector: 'ta-server-settings',
  imports: [BackupStatus, NumberRow, SelectRow, TranslocoPipe, ErrorMessagePipe],
  providers: [provideSettingsTexts(), ServerSettingsLive],
  templateUrl: './server-settings.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ServerSettings implements OnInit, OnDestroy {
  protected readonly push = inject(PushSettings);
  protected readonly store = inject(ServerSettingsStore);
  private readonly live = inject(ServerSettingsLive);
  private readonly formats = inject(FormatSettingsStore);

  protected readonly idleLimits = IDLE_MINUTES;
  protected readonly readOnly = computed(() => !this.store.editable());
  private readonly hostKnown = computed(() => this.store.memTotalBytes() !== null);
  /** Containers and memory change only against a known budget; the server refuses them else. */
  protected readonly containersLocked = computed(() => this.readOnly() || !this.hostKnown());
  protected readonly idleMinutes = computed(() => this.store.settings()?.idleMinutes ?? 0);
  protected readonly maxRunning = computed(() => this.store.settings()?.maxRunning ?? 0);
  protected readonly maxRunningLimit = computed(() =>
    maxRunningLimit(this.store.memTotalBytes(), this.maxRunning()),
  );
  private readonly memoryMib = computed(() => this.store.settings()?.memoryPerContainerMib ?? 0);
  protected readonly memoryValue = computed(() => String(this.memoryMib()));
  protected readonly memoryOptions = computed(() =>
    memoryChoicesMib(this.store.memTotalBytes(), this.memoryMib()).map((mib) =>
      memoryOption(mib, this.gb(mib)),
    ),
  );
  /** What the page tells about the memory: when it applies, what fits, when to take care. */
  protected readonly memoryNotes = computed<readonly MemoryNote[]>(() => [
    { key: 'settings.server.memory.note', params: {} },
    ...this.budgetNotes(),
    ...this.lowMemoryNotes(),
  ]);

  ngOnInit(): void {
    this.live.start();
  }

  ngOnDestroy(): void {
    this.live.stop();
  }

  protected reload(): void {
    void this.store.load();
  }

  protected setIdle(idleMinutes: number): void {
    void this.store.save({ idleMinutes });
  }

  protected setMaxRunning(maxRunning: number): void {
    void this.store.save({ maxRunning });
  }

  protected setMemory(mib: string): void {
    void this.store.save({ memoryPerContainerMib: Number(mib) });
  }

  private budgetNotes(): readonly MemoryNote[] {
    const total = this.store.memTotalBytes();
    if (total === null) return [{ key: 'settings.server.memory.hostUnknown', params: {} }];
    const largest = this.store.largestMemoryMib();
    const params = {
      count: this.maxRunning(),
      budget: this.gb(agentBudgetMib(total)),
      min: this.gb(MEMORY_PER_CONTAINER_MIB.min),
      memory: largest === null ? '' : this.gb(largest),
    };
    const key = largest === null ? 'noneFits' : 'fits';
    return [{ key: `settings.server.memory.${key}`, params }];
  }

  private lowMemoryNotes(): readonly MemoryNote[] {
    const low = this.hostKnown() && this.memoryMib() < COMFORTABLE_MEMORY_MIB;
    return low
      ? [
          {
            key: 'settings.server.memory.low',
            params: { sessions: suggestedTaubeSessions(this.memoryMib()) },
          },
        ]
      : [];
  }

  private gb(mib: number): string {
    return formatNumber(toGib(mib), this.formats.settings(), GIB_DIGITS);
  }
}
