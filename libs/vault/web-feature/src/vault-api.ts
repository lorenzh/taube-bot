import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuditPage } from '@taube-bot/audit/contracts';
import { AgentId } from '@taube-bot/shared/contracts';
import { VaultEntry } from '@taube-bot/vault/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import * as z from 'zod';
import { injectOnline } from './online';

const AgentList = z.array(z.object({ id: AgentId, name: z.string() }));
const ErrorResponse = z.object({ code: z.string().regex(/^[a-z-]+\.[a-z-]+$/) });
const TIMEOUT_MS = 15000;
export const VAULT = '/api/vault';
export const pathFor = (entry: VaultEntry) => VAULT + '/' + encodeURIComponent(entry.id);

@Injectable()
export class VaultApi {
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  readonly online = injectOnline();
  readonly busy = signal(false);
  readonly error = signal('');
  readonly agents = signal<z.output<typeof AgentList>>([]);
  private async send(
    method: string,
    path: string,
    body?: unknown,
    params?: Record<string, string>,
  ) {
    return firstValueFrom(
      this.http
        .request<unknown>(method, path, { body, params: params ?? {} })
        .pipe(timeout(TIMEOUT_MS), takeUntilDestroyed(this.destroy)),
    );
  }
  async loadAgents() {
    const list = AgentList.parse(await this.send('GET', '/api/agents'));
    this.agents.set(list);
  }
  async list() {
    return VaultEntry.array().parse(await this.send('GET', VAULT));
  }
  async audit(params: Record<string, string>) {
    return AuditPage.parse(await this.send('GET', '/api/audit', undefined, params));
  }
  async change(method: string, path: string, body?: unknown) {
    return VaultEntry.parse(await this.send(method, path, body));
  }
  async remove(entry: VaultEntry) {
    await this.send('DELETE', pathFor(entry));
  }
  async run(action: () => Promise<void>) {
    if (this.busy() || !this.online()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await action();
    } catch (error) {
      const parsed = ErrorResponse.safeParse(
        error instanceof HttpErrorResponse ? error.error : null,
      );
      this.error.set(parsed.success ? parsed.data.code : 'vault-client.failed');
    } finally {
      this.busy.set(false);
    }
  }
}
