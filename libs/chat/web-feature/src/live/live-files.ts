import {
  Component,
  ChangeDetectionStrategy,
  inject,
  signal,
  computed,
  resource,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideFolder,
  lucideFile,
  lucideDownload,
  lucideArrowUp,
  lucideRefreshCw,
} from '@ng-icons/lucide';
import { ChatStore, LiveApi } from '@taube-bot/chat/web-data-access';
import { HlmButton } from '@taube-bot/shared/helm/button';

@Component({
  selector: 'ta-live-files',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HlmButton, TranslocoPipe, NgIcon],
  providers: [
    provideIcons({ lucideFile, lucideFolder, lucideArrowUp, lucideDownload, lucideRefreshCw }),
  ],
  templateUrl: './live-files.html',
  host: { class: 'block p-3 text-sm' },
})
export class LiveFiles {
  private readonly api = inject(LiveApi);
  private readonly chat = inject(ChatStore);
  private readonly id = computed(() => this.chat.agent()?.id ?? '');
  protected readonly path = signal('');
  protected readonly file = signal(false);
  protected readonly result = resource({
    params: () => ({ id: this.id(), path: this.path(), file: this.file() }),
    loader: async ({ params: { id, path, file }, abortSignal }) =>
      file
        ? { preview: await this.api.preview(id, path, abortSignal) }
        : { listing: await this.api.files(id, path, abortSignal) },
  });
  protected open(path: string, file = false) {
    this.path.set(path);
    this.file.set(file);
  }
  protected up() {
    this.open(this.path().split('/').slice(0, -1).join('/'));
  }
  protected child(name: string) {
    return this.path() ? this.path() + '/' + name : name;
  }
  protected download(path: string) {
    return this.api.download(this.id(), path);
  }
}
