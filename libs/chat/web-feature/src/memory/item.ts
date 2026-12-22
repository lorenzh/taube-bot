import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import type { MemoryItem, MemoryCommand } from '@taube-bot/chat/contracts';
import { MemoryApi } from '@taube-bot/chat/web-data-access';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { injectDisplay, MemoryStatus } from './common';

@Component({
  selector: 'ta-memory-actions',
  imports: [TranslocoPipe, HlmButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './memory-actions.html',
})
class MemoryActions {
  readonly entry = input.required<MemoryItem>();
  readonly busy = input(false);
  readonly edited = output<MemoryItem>();
  readonly changed = output<MemoryCommand>();
  readonly history = output();
  protected readonly deleting = signal(false);
  protected readonly api = inject(MemoryApi);
  protected change(action: 'delete' | 'archive' | 'accept' | 'reject') {
    const { id, version } = this.entry();
    this.changed.emit({ action, id, version });
  }
}
@Component({
  selector: 'ta-memory-versions',
  imports: [TranslocoPipe, HlmButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './memory-versions.html',
})
class MemoryVersions {
  protected messageKey(key: string) {
    return 'memory.' + key;
  }

  readonly entry = input.required<MemoryItem>();
  readonly busy = input(false);
  readonly versions = input<MemoryItem[] | null>(null);
  readonly next = input<number | null>(null);
  readonly restored = output<number>();
  readonly more = output<number>();
  protected readonly display = injectDisplay();
  protected readonly api = inject(MemoryApi);
  protected canRestore(row: MemoryItem) {
    return (
      row.status === 'active' &&
      row.version !== this.entry().version &&
      this.entry().status !== 'pending'
    );
  }
}
@Component({
  selector: 'ta-memory-item',
  imports: [TranslocoPipe, RouterLink, MemoryActions, MemoryVersions, MemoryStatus],
  providers: [MemoryApi],
  templateUrl: './item.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Item {
  protected messageKey(key: string) {
    return 'memory.' + key;
  }

  readonly entry = input.required<MemoryItem>();
  readonly scope = input.required<string>();
  readonly busy = input(false);
  readonly edited = output<MemoryItem>();
  readonly changed = output<MemoryCommand>();
  protected readonly display = injectDisplay();

  protected readonly api = inject(MemoryApi);
  protected readonly versions = signal<MemoryItem[] | null>(null);
  protected readonly next = signal<number | null>(null);
  protected readonly proposal = computed(() =>
    this.entry().archive ? 'suggestArchive' : this.entry().targetId ? 'suggestEdit' : 'suggestNew',
  );
  protected readonly source = computed(() => {
    const value = this.entry();
    const agent = value.scope === '@global' ? value.author : value.scope;
    return value.sourceId && agent !== '@owner' ? agent : null;
  });
  protected restore(from: number) {
    const { id, version } = this.entry();
    this.changed.emit({ action: 'restore', id, version, from });
  }
  protected async history(offset = 0) {
    const item = this.entry();
    const result = await this.api.memories({
      action: 'history',
      id: item.targetId ?? item.id,
      offset,
    });
    if (!result) return;
    this.versions.update((old) => (offset ? [...(old ?? []), ...result.items] : result.items));
    this.next.set(result.nextOffset);
  }
}
