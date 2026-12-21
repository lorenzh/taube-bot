import { ChangeDetectionStrategy, Component, computed, inject, OnInit } from '@angular/core';
import { TranslocoPipe, translateSignal } from '@jsverse/transloco';
import { PasskeysStore } from '@taube-bot/auth/web-data-access';
import {
  PasskeyAdd,
  PasskeyList,
  type PasskeyRename,
  type PasskeyView,
} from '@taube-bot/auth/web-ui';
import { ErrorMessagePipe } from '@taube-bot/shared/i18n';
import { formatDate } from '@taube-bot/shared/util';
import { provideAuthTexts } from '../i18n/auth-texts';
import { injectFormatSettings } from '../lib/format-settings';

/** Passkeys in the settings (spec §11.4): add, rename, remove; the last one stays. */
@Component({
  selector: 'ta-passkey-settings',
  imports: [PasskeyList, PasskeyAdd, TranslocoPipe, ErrorMessagePipe],
  providers: [provideAuthTexts()],
  templateUrl: './passkey-settings.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PasskeySettings implements OnInit {
  protected readonly store = inject(PasskeysStore);
  private readonly format = injectFormatSettings();
  private readonly unnamed = translateSignal('passkeys.unnamed');

  protected readonly views = computed<readonly PasskeyView[]>(() =>
    this.store.passkeys().map(({ id, name, createdAt }) => ({
      id,
      name: name ?? this.unnamed(),
      createdLabel: formatDate(createdAt, this.format()),
    })),
  );

  ngOnInit(): void {
    void this.store.load();
  }

  protected add(name: string): void {
    void this.store.add(name);
  }

  protected rename({ id, name }: PasskeyRename): void {
    void this.store.rename(id, name);
  }

  protected remove(id: string): void {
    void this.store.remove(id);
  }
}
