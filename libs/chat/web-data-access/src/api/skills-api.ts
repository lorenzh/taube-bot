import { HttpClient } from '@angular/common/http';
import { inject, Injectable, DestroyRef, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import { SkillsResult, type SkillsCommand } from '@taube-bot/agents/contracts/skills';

/** Scoped to one view. Never render parser output or upstream diagnostics. */
@Injectable()
export class SkillsApi {
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  async send(body: SkillsCommand): Promise<SkillsResult | null> {
    if (this.busy() || this.destroy.destroyed) return null;
    this.error.set(null);
    this.busy.set(true);
    try {
      const response = this.http
        .post<unknown>('/api/skills', body, { timeout: 90000 })
        .pipe(takeUntilDestroyed(this.destroy));
      const parsed = SkillsResult.parse(await firstValueFrom(response));
      if (!parsed.error) return parsed;
      this.error.set(
        ['missing', 'conflict', 'invalid', 'limit'].includes(parsed.error)
          ? parsed.error
          : 'failed',
      );
    } catch {
      this.error.set('failed');
    } finally {
      this.busy.set(false);
    }
    return null;
  }
}
