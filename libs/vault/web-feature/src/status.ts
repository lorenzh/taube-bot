import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { ErrorMessagePipe } from '@taube-bot/shared/i18n';
import { VaultApi } from './vault-api';
@Component({
  selector: 'ta-vault-status',
  imports: [TranslocoPipe, ErrorMessagePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!api.online()) {
      <p role="status">{{ 'vault.offline' | transloco }}</p>
    }
    @if (api.error()) {
      <p role="alert" class="text-destructive">{{ api.error() | errorMessage }}</p>
    }
    @if (api.busy()) {
      <p role="status">{{ 'vault.busy' | transloco }}</p>
    }
  `,
})
export class VaultStatus {
  protected readonly api = inject(VaultApi);
}
