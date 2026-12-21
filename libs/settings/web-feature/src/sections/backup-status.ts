import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { catchError, exhaustMap, map, of, timer, timeout } from 'rxjs';
import * as z from 'zod';
import { FormatSettingsStore } from '@taube-bot/settings/web-data-access/formats';
import { formatDateTime } from '@taube-bot/shared/util';

const Status = z.object({
  state: z.enum(['pending', 'running', 'success', 'failed']),
  last: z.iso.datetime().nullable(),
  next: z.iso.datetime().nullable(),
});
const REFRESH = 60000;
const TIMEOUT = 10000;
@Component({
  selector: 'ta-backup-status',
  imports: [TranslocoPipe],
  templateUrl: './backup-status.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BackupStatus {
  private readonly http = inject(HttpClient);
  private readonly formats = inject(FormatSettingsStore);
  protected readonly status = toSignal(
    timer(0, REFRESH).pipe(
      exhaustMap(() =>
        this.http.get<unknown>('/api/backup').pipe(
          timeout(TIMEOUT),
          map((data) => Status.parse(data)),
          catchError(() => of(null)),
        ),
      ),
    ),
  );
  protected label(state: string) {
    return 'settings.backup.' + state;
  }
  protected format(value: string) {
    return formatDateTime(value, this.formats.settings());
  }
}
