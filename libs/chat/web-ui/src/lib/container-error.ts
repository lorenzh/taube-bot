import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { HlmButton } from '@taube-bot/shared/helm/button';
import type { FailureCause } from '@taube-bot/runtime/contracts';
import { stripAnsi } from './strip-ansi';

/**
 * A container in `error` (spec §2.1, §2.2): the cause, "Erneut versuchen" and the last lines
 * of the setup output, folded away. The lines are plain text, stripped of terminal control. Texts: `chat.containerError.*`.
 */
@Component({
  selector: 'ta-container-error',
  imports: [HlmButton, TranslocoPipe],
  templateUrl: './container-error.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContainerError {
  readonly cause = input<FailureCause | null>(null);
  /** `start`: a failed start, which the server retries twice by itself; `run`: a crash. */
  readonly during = input<'start' | 'run' | null>(null);
  readonly setupOutput = input<readonly string[]>([]);
  readonly busy = input(false);
  readonly retry = output();

  /** The setup script's own terminal control would show as clutter. */
  protected readonly lines = computed(() => this.setupOutput().map(stripAnsi));
  protected readonly causeKey = computed(() => `chat.cause.${this.cause()}`);
}
