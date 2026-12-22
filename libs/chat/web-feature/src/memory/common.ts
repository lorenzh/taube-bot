import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronLeft } from '@ng-icons/lucide';
import { TranslocoPipe } from '@jsverse/transloco';
import { MemoryApi } from '@taube-bot/chat/web-data-access';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { formatDateTime, formatNumber } from '@taube-bot/shared/util';
import { injectFormatSettings } from '../lib/format-settings';
export const pageHost = {
  class: 'mx-auto block w-full max-w-xl space-y-4 px-4 pb-8 wrap-anywhere',
};
export function injectDisplay() {
  const settings = injectFormatSettings();
  return {
    date: (value: string) => formatDateTime(value, settings()),
    num: (n: number) => formatNumber(n, settings()),
  };
}
@Component({
  selector: 'ta-memory-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HlmButton, RouterLink, NgIcon, TranslocoPipe],
  providers: [provideIcons({ lucideChevronLeft })],
  host: {
    class:
      'bg-background sticky top-0 z-10 -mx-4 flex items-center gap-2 border-b px-2 pt-[calc(env(safe-area-inset-top)+0.375rem)] pb-1.5',
  },
  template: ` <a
      hlmBtn
      variant="ghost"
      class="size-11 shrink-0 px-0"
      [routerLink]="back()"
      [queryParams]="query()"
      [attr.aria-label]="'memory.back' | transloco"
      ><ng-icon name="lucideChevronLeft" aria-hidden="true" class="text-xl"
    /></a>
    <div class="min-w-0">
      <h1 class="text-[17px] font-semibold tracking-tight">
        {{ messageKey(titleKey()) | transloco }}
      </h1>
      @if (agent()) {
        <p class="truncate text-sm text-muted-foreground">{{ agent() }}</p>
      }
    </div>`,
})
export class MemoryHeader {
  protected messageKey(key: string) {
    return 'memory.' + key;
  }

  protected readonly query = () => (this.back() === '/settings' ? { area: 'server' } : null);
  readonly titleKey = input.required<string>();
  readonly back = input.required<string>();
  readonly agent = input<string>();
}
@Component({
  selector: 'ta-memory-status',
  imports: [TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (api.error(); as error) {
      <p role="alert" class="text-destructive text-sm">{{ messageKey(error) | transloco }}</p>
    } @else if (api.busy()) {
      <p role="status" class="text-muted-foreground text-sm">{{ 'memory.loading' | transloco }}</p>
    } @else if (saved()) {
      <p role="status" class="text-sm">{{ 'memory.saved' | transloco }}</p>
    }`,
})
export class MemoryStatus {
  protected messageKey(key: string) {
    return 'memory.' + key;
  }

  protected readonly api = inject(MemoryApi);
  readonly saved = input(false);
}
