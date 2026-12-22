import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  signal,
  type OnInit,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { type ContextPolicy } from '@taube-bot/chat/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import { MemoryApi } from '@taube-bot/chat/web-data-access';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { MemoryStatus } from './common';

@Component({
  selector: 'ta-memory-policy',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HlmButton, MemoryStatus, TranslocoPipe],
  providers: [MemoryApi],
  template: ` <details class="rounded-xl border p-3 text-sm">
    <summary class="cursor-pointer font-medium">{{ 'memory.policy' | transloco }}</summary>
    @if (draft(); as value) {
      @for (key of keys; track key) {
        <label class="flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            class="size-5"
            [disabled]="api.busy()"
            [checked]="value[key]"
            (change)="toggle(value, key)"
          />{{ messageKey(key) | transloco }}</label
        >
      }
      <button type="button" class="h-11" hlmBtn [disabled]="api.busy()" (click)="save(value)">
        {{ 'memory.save' | transloco }}
      </button>
    }
    <ta-memory-status [saved]="saved()" />
  </details>`,
})
export class MemoryPolicy implements OnInit {
  protected messageKey(key: string) {
    return 'memory.' + key;
  }

  readonly agent = input.required<AgentId>();
  protected readonly draft = signal<ContextPolicy | null>(null);
  protected readonly keys = ['summaries', 'injection', 'tools'] as const;
  protected readonly api = inject(MemoryApi);
  protected readonly saved = signal(false);
  async ngOnInit() {
    const result = await this.api.context({ action: 'policy', agentId: this.agent() });
    this.draft.set(result?.policy ?? null);
  }
  protected toggle(value: ContextPolicy, key: keyof ContextPolicy) {
    this.saved.set(false);
    this.draft.set({ ...value, [key]: !value[key] });
  }
  protected async save(policy: ContextPolicy) {
    this.saved.set(
      !!(await this.api.context({ action: 'savePolicy', agentId: this.agent(), policy })),
    );
  }
}
