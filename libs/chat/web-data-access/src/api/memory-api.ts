import { HttpClient } from '@angular/common/http';
import { inject, Injectable, DestroyRef, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import {
  ContextResult,
  MemoryResult,
  type ContextCommand,
  type MemoryCommand,
} from '@taube-bot/chat/contracts';
import type { ZodType } from 'zod';

/** One command at a time per editor. Discard responses after navigation. */
@Injectable()
export class MemoryApi {
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  context(command: ContextCommand) {
    return this.send('/api/context', command, ContextResult);
  }
  memories(command: MemoryCommand) {
    return this.send('/api/memories', command, MemoryResult);
  }
  private async send<T extends { error?: string | null | undefined }>(
    path: string,
    body: unknown,
    schema: ZodType<T>,
  ): Promise<T | null> {
    if (this.busy() || this.destroy.destroyed) return null;
    this.error.set(null);
    this.busy.set(true);
    try {
      const response = this.http
        .post<unknown>(path, body, { timeout: path === '/api/context' ? 65000 : 15000 })
        .pipe(takeUntilDestroyed(this.destroy));
      const parsed = schema.parse(await firstValueFrom(response));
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
