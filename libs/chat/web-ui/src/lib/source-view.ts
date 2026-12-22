import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { sourceRuns, type SourceLanguage } from './source-runs';

@Component({
  selector: 'ta-source-view',
  template: `
    @for (run of runs(); track $index) {
      <span [class]="run.style">{{ run.text }}</span>
    }
  `,
  host: {
    class: 'whitespace-pre-wrap wrap-anywhere',
    '[class.font-mono]': "language() === 'bash'",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SourceView {
  readonly text = input.required<string>();
  readonly language = input.required<SourceLanguage>();
  protected readonly runs = computed(() => sourceRuns(this.text(), this.language()));
}
