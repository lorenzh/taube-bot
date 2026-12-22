import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { SummaryText } from '@taube-bot/chat/contracts';
@Component({
  selector: 'ta-summary-body',
  imports: [TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block space-y-2' },
  template: `
    <p class="whitespace-pre-wrap">{{ text().full }}</p>
    <details>
      <summary class="cursor-pointer py-2 text-sm font-medium">
        {{ 'memory.shortVariant' | transloco }}
      </summary>
      <p class="border-l-2 pl-3 whitespace-pre-wrap text-muted-foreground">{{ text().short }}</p>
    </details>
  `,
})
export class SummaryBody {
  readonly text = input.required<SummaryText>();
}
