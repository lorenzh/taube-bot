import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { exhaustMap, timeout, timer, catchError, of } from 'rxjs';
import { VaultEntry } from '@taube-bot/vault/contracts';
import { provideVaultTexts } from './i18n/vault-texts';
import { VAULT } from './vault-api';

const REFRESH_MS = 30000;
@Component({
  selector: 'ta-vault-requests',
  imports: [RouterLink, TranslocoPipe],
  providers: [provideVaultTexts()],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (item of pending(); track item.id) {
      <a class="block rounded-xl border p-4 wrap-anywhere" [routerLink]="['/vault', item.id]">
        <strong>{{ 'vault.request' | transloco }} · {{ item.name }} ›</strong>
        <span class="block text-sm">{{ item.description }}</span>
      </a>
    }
  `,
})
export class VaultRequests {
  readonly agent = input.required<string>();
  private readonly http = inject(HttpClient);
  private readonly entries = signal<VaultEntry[]>([]);
  protected readonly pending = computed(() =>
    this.entries().filter((item) => item.createdBy === this.agent() && item.state === 'requested'),
  );
  constructor() {
    effect((onCleanup) => {
      const stream = timer(0, REFRESH_MS).pipe(
        exhaustMap(() =>
          this.http.get<unknown>(VAULT).pipe(
            timeout(REFRESH_MS),
            catchError(() => of([])),
          ),
        ),
      );
      const subscription = stream.subscribe((data) => {
        const parsed = VaultEntry.array().safeParse(data);
        this.entries.set(parsed.success ? parsed.data : []);
      });
      onCleanup(() => subscription.unsubscribe());
    });
  }
}
