import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Subagent, SubagentDetail } from '@taube-bot/chat/contracts';
import {
  catchError,
  EMPTY,
  exhaustMap,
  expand,
  firstValueFrom,
  map,
  of,
  reduce,
  timer,
  takeWhile,
} from 'rxjs';
import * as z from 'zod';

const path = (agent: string) => '/api/subagents/' + encodeURIComponent(agent);
const endpoint = (agent: string, id: string) => path(agent) + '/' + encodeURIComponent(id);
const pageSize = 50;
const list = z.array(Subagent);

@Injectable({ providedIn: 'root' })
export class SubagentApi {
  private readonly http = inject(HttpClient);
  list(agent: string, view: 'list' | 'cards', since = '') {
    const read = (offset: number) =>
      this.http
        .get(path(agent), { params: { view, offset, since } })
        .pipe(map((rows) => list.parse(rows)));
    return timer(0, 5000).pipe(
      exhaustMap(() =>
        read(0).pipe(
          expand((rows, index) =>
            rows.length === pageSize ? read((index + 1) * pageSize) : EMPTY,
          ),
          reduce((all, rows) => all.concat(rows), [] as Subagent[]),
          map((rows) => [...new Map(rows.map((row) => [row.id, row])).values()]),
          catchError(() => of(null)),
        ),
      ),
    );
  }
  detail(agent: string, id: string, preview: boolean) {
    if (!id || id === '.' || id === '..') return of(null);
    return timer(0, 3000).pipe(
      exhaustMap(() =>
        this.http
          .get(endpoint(agent, id), { params: { view: preview ? 'preview' : 'history' } })
          .pipe(
            map((value) => SubagentDetail.parse(value)),
            catchError(() => of(null)),
          ),
      ),
      takeWhile((value) => !value?.row.endedAt, true),
    );
  }
  async stop(agent: string, id: string) {
    return firstValueFrom(
      this.http.post(endpoint(agent, id) + '/stop', {}).pipe(
        map(() => true),
        catchError(() => of(false)),
      ),
    );
  }
}
