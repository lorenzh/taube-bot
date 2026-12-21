import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  SERVER_SETTINGS_API,
  ServerSettingsView,
  type ServerSettingsChange,
} from '@taube-bot/settings/contracts';
import { err, ok, type Result } from '@taube-bot/shared/contracts';
import { firstValueFrom, type Observable } from 'rxjs';
import { SETTINGS_CLIENT_ERROR } from './settings-client-error.constants';

/** The view, or the error code the app translates (`errors.<code>`). */
export type SettingsResult = Result<ServerSettingsView, string>;

const NO_ANSWER = 0;

/** The `code` the server's error body names, if it is a settings, runtime or shared code. */
function serverCode(error: HttpErrorResponse): string | undefined {
  const body: unknown = error.error;
  const code = typeof body === 'object' && body !== null ? Reflect.get(body, 'code') : undefined;
  return typeof code === 'string' ? code : undefined;
}

function failureCode(error: unknown): string {
  if (!(error instanceof HttpErrorResponse)) return SETTINGS_CLIENT_ERROR.failed;
  if (error.status === NO_ANSWER) return SETTINGS_CLIENT_ERROR.network;
  return serverCode(error) ?? SETTINGS_CLIENT_ERROR.failed;
}

/** The browser's side of `/api/settings/server`; answers are checked with the contract. */
@Injectable({ providedIn: 'root' })
export class ServerSettingsApi {
  private readonly http = inject(HttpClient);

  load(): Promise<SettingsResult> {
    return this.read(this.http.get(SERVER_SETTINGS_API));
  }

  save(change: ServerSettingsChange): Promise<SettingsResult> {
    return this.read(this.http.patch(SERVER_SETTINGS_API, change));
  }

  private async read(call: Observable<unknown>): Promise<SettingsResult> {
    try {
      const parsed = ServerSettingsView.safeParse(await firstValueFrom(call));
      return parsed.success ? ok(parsed.data) : err(SETTINGS_CLIENT_ERROR.failed);
    } catch (error) {
      return err(failureCode(error));
    }
  }
}
