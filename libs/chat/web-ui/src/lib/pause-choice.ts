import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { SendMode } from '@taube-bot/chat/contracts';

/**
 * After a pause (spec §9.4, §11.1): "Fortsetzen" in the same session, preselected, or "Neu
 * beginnen" in a new one with a handover. The choice applies to the next message. Texts: `chat.pause.*`.
 */
@Component({
  selector: 'ta-pause-choice',
  imports: [TranslocoPipe],
  templateUrl: './pause-choice.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PauseChoice {
  readonly mode = model<SendMode>('continue');
  /** How long ago the last message was, e.g. "vor 14 Std."; empty when unknown. */
  readonly since = input('');
  protected readonly options = (['continue', 'new'] as const).map((mode) => ({
    mode,
    label: `chat.pause.${mode}`,
    hint: `chat.pause.${mode}Hint`,
    testId: `mode-${mode}`,
  }));
}
