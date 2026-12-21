import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Proposal, GlobalFiles, type ProposalDecision } from '@taube-bot/agents/contracts';
import { catchError, exhaustMap, firstValueFrom, map, of, timer } from 'rxjs';
import * as z from 'zod';

const path = '/api/proposals';
const files = path + '/global';
const pending = z.array(Proposal);
@Injectable({ providedIn: 'root' })
export class ProposalApi {
  private readonly http = inject(HttpClient);
  pending(offset: number) {
    return timer(0, 5000).pipe(
      exhaustMap(() =>
        this.http.get(path, { params: { offset } }).pipe(
          map((data) => pending.parse(data)),
          catchError(() => of(null)),
        ),
      ),
    );
  }
  decide(id: number, decision: ProposalDecision) {
    return firstValueFrom(
      this.http.post(path + '/' + id + '/' + decision, {}).pipe(
        map(() => true),
        catchError(() => of(false)),
      ),
    );
  }
  globals(value?: GlobalFiles) {
    const request = value ? this.http.put(files, value) : this.http.get(files);
    return firstValueFrom(
      request.pipe(
        map((data) => GlobalFiles.parse(data)),
        catchError(() => of(null)),
      ),
    );
  }
}
