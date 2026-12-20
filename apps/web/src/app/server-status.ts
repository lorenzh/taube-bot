import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, map, of } from 'rxjs';

export const HEALTH_URL = '/api/health';

export type ServerStatus = 'checking' | 'reachable' | 'unreachable';

@Injectable({ providedIn: 'root' })
export class ServerStatusStore {
  private readonly http = inject(HttpClient);

  readonly status = toSignal(
    this.http.get<{ status: string }>(HEALTH_URL).pipe(
      map((body): ServerStatus => (body.status === 'ok' ? 'reachable' : 'unreachable')),
      catchError(() => of<ServerStatus>('unreachable')),
    ),
    { initialValue: 'checking' as ServerStatus },
  );
}
