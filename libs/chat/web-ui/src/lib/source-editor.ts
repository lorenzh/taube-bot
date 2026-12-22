import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import type { SourceLanguage } from './source-runs';
import { SourceView } from './source-view';

/** Native editing owns focus, selection, undo, composition and scrolling. */
@Component({
  selector: 'ta-source-editor',
  imports: [SourceView],
  templateUrl: './source-editor.html',
  styleUrl: './source-editor.css',
  host: { '[class.compact]': 'compact()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SourceEditor {
  readonly text = input.required<string>();
  readonly language = input.required<SourceLanguage>();
  readonly label = input.required<string>();
  readonly textareaId = input<string | null>(null);
  readonly placeholder = input('');
  readonly disabled = input(false);
  readonly invalid = input(false);
  readonly compact = input(false);
  readonly edited = output<string>();
  private readonly area = viewChild.required<ElementRef<HTMLTextAreaElement>>('area');
  private readonly mirror = viewChild.required('mirror', { read: ElementRef<HTMLElement> });
  protected readonly composing = signal(false);
  protected readonly native = computed(() => this.composing() || this.invalid());
  protected readonly source = computed(() =>
    this.native() ? '' : this.text().replace(/\r\n?/g, '\n'),
  );

  constructor() {
    // When a change grows the content the old layer may have clamped the scroll offset.
    afterRenderEffect(() => {
      this.source();
      this.syncScroll();
    });
  }

  protected syncScroll() {
    const area = this.area().nativeElement;
    const mirror = this.mirror().nativeElement;
    mirror.scrollTop = area.scrollTop;
    mirror.scrollLeft = area.scrollLeft;
  }
}
