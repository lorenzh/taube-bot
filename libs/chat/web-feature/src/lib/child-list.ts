import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import type { Subagent } from '@taube-bot/chat/contracts';
import { SubagentApi } from '@taube-bot/chat/web-data-access';
import { formatDateTime } from '@taube-bot/shared/util';
import { map, startWith, switchMap } from 'rxjs';
import { injectFormatSettings } from './format-settings';
import { duration } from './child-view';

function groups(rows: Subagent[]) {
  const since = Date.now() - 30 * 86400000;
  return [
    { key: 'active', rows: rows.filter((r) => !r.endedAt) },
    { key: 'finished', rows: rows.filter((r) => r.endedAt && Date.parse(r.endedAt) >= since) },
  ];
}
@Component({
  selector: 'ta-child-list',
  imports: [RouterLink, TranslocoPipe],
  templateUrl: './child-list.html',
  host: { class: 'block space-y-6' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChildList {
  protected readonly prefix = 'chat.children.';
  readonly agent = input.required<string>();
  private readonly api = inject(SubagentApi);
  private readonly format = injectFormatSettings();
  protected readonly groups = toSignal(
    toObservable(this.agent).pipe(
      switchMap((agent) =>
        this.api.list(agent, 'list').pipe(
          map((rows) => (rows ? groups(rows) : null)),
          startWith(undefined),
        ),
      ),
    ),
  );
  protected readonly icons = {
    running: '◉',
    queued: '◷',
    completed: '✓',
    failed: '!',
    interrupted: '■',
  };
  protected time(row: Subagent) {
    return row.endedAt ? formatDateTime(row.endedAt, this.format()) : duration(row);
  }
}
