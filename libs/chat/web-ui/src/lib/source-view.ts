import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { sourceRuns, type SourceLanguage } from './source-runs';

@Component({
  selector: 'ta-source-view',
  template: `
    @for (run of runs(); track $index) {
      <span [class]="run.style">{{ run.text }}</span>
    }
  `,
  // The editable layer uses the same metrics as the textarea, even for headings.
  styles: `
    :host(.editor) span {
      font: inherit;
    }
    :host(.editor) .font-semibold,
    :host(.editor) .font-bold {
      text-shadow: 0.04em 0 currentColor;
    }
    :host(.editor) .font-semibold {
      color: var(--foreground);
      text-decoration: underline;
      text-underline-offset: 0.2em;
    }
    :host(.editor) .font-mono {
      background: var(--muted);
    }
    :host(.editor) .italic {
      font-style: italic;
    }
    :host(.editor.trailing)::after {
      content: '\\200b';
    }
  `,
  host: {
    '[class.trailing]': "text().endsWith('\\n')",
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
