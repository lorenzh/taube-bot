import {
  afterNextRender,
  ElementRef,
  inject,
  Injector,
  viewChild,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  signal,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { HlmInput } from '@taube-bot/shared/helm/input';
import { PASSKEY_NAME_MAX_LENGTH } from './input-limits';
import type { PasskeyView } from './passkey-view';

type RowMode = 'view' | 'rename' | 'remove';

/**
 * One passkey with its changes (spec §11.4): rename inline, remove after a confirmation. The
 * last passkey has no remove button; the server refuses it as well. Texts: `auth.passkeys.*`.
 */
@Component({
  selector: 'ta-passkey-row',
  imports: [HlmButton, HlmInput, TranslocoPipe],
  templateUrl: './passkey-row.html',
  host: { role: 'listitem', class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PasskeyRow {
  readonly passkey = input.required<PasskeyView>();
  readonly removable = input(false);
  readonly busy = input(false);
  readonly renamed = output<string>();
  readonly removed = output();

  private readonly injector = inject(Injector);
  private readonly renameInput = viewChild<ElementRef<HTMLInputElement>>('renameInput');
  private readonly cancelRemove = viewChild<ElementRef<HTMLButtonElement>>('cancelRemove');
  private readonly renameButton = viewChild<ElementRef<HTMLButtonElement>>('renameButton');
  private readonly removeButton = viewChild<ElementRef<HTMLButtonElement>>('removeButton');

  protected readonly nameMax = PASSKEY_NAME_MAX_LENGTH;
  protected readonly mode = signal<RowMode>('view');
  protected readonly draft = signal('');
  protected readonly nameTooLong = computed(() => this.draft().length > PASSKEY_NAME_MAX_LENGTH);
  protected readonly canSave = computed(
    () =>
      !this.busy() &&
      this.draft().trim() !== '' &&
      !this.nameTooLong() &&
      this.draft().trim() !== this.passkey().name,
  );

  protected startRename(): void {
    this.draft.set(this.passkey().name);
    this.mode.set('rename');
    afterNextRender(() => this.renameInput()?.nativeElement.focus(), { injector: this.injector });
  }

  protected startRemove(): void {
    this.mode.set('remove');
    afterNextRender(() => this.cancelRemove()?.nativeElement.focus(), { injector: this.injector });
  }

  protected cancel(): void {
    const trigger = this.mode() === 'remove' ? this.removeButton : this.renameButton;
    this.mode.set('view');
    afterNextRender(() => trigger()?.nativeElement.focus(), { injector: this.injector });
  }

  protected setDraft(event: Event): void {
    this.draft.set((event.target as HTMLInputElement).value);
  }

  protected save(event: Event): void {
    event.preventDefault();
    if (!this.canSave()) return;
    this.renamed.emit(this.draft().trim());
    this.mode.set('view');
  }

  protected confirmRemove(): void {
    this.removed.emit();
    this.mode.set('view');
  }
}
