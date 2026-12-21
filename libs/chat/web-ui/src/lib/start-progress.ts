import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { START_PHASES } from '@taube-bot/runtime/contracts';
import type { StartPhase } from '@taube-bot/runtime/contracts';

interface Step {
  readonly phase: StartPhase;
  readonly state: 'done' | 'active' | 'pending';
  readonly label: string;
}

function stateAt(index: number, current: number): Step['state'] {
  if (index < current) return 'done';
  return index === current ? 'active' : 'pending';
}

/**
 * The start of a container as steps (spec §2.1, §2.2, §11.1): what is done, what runs and
 * what comes. Without a phase every step is pending. Texts: `chat.start.*`.
 */
@Component({
  selector: 'ta-start-progress',
  imports: [TranslocoPipe],
  templateUrl: './start-progress.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StartProgress {
  readonly phase = input<StartPhase | null>(null);
  /** A message waits for the container. */
  readonly hasWaiting = input(false);

  protected readonly steps = computed<Step[]>(() => {
    const phase = this.phase();
    const current = phase === null ? -1 : START_PHASES.indexOf(phase);
    return START_PHASES.map((name, index) => ({
      phase: name,
      state: stateAt(index, current),
      label: `chat.start.phase.${name}`,
    }));
  });
}
