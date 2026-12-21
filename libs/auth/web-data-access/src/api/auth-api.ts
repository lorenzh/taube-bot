import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from '@simplewebauthn/browser';
import { Device, Passkey, SetupStatus } from '@taube-bot/auth/contracts';
import { err, ok, parseInput, type Result } from '@taube-bot/shared/contracts';
import { firstValueFrom, type Observable } from 'rxjs';
import * as z from 'zod';
import { AUTH_API, PASSKEY_API } from './auth-api.constants';
import { failureCode } from './api-failure';
import { CreationOptions, RequestOptions } from './webauthn-options';

/** An answer of the auth routes: the value, or the error code the app translates. */
export type ApiResult<Value> = Result<Value, string>;

export interface RegistrationRequest {
  readonly response: RegistrationResponseJSON;
  /** The name the passkey gets in the list. */
  readonly name: string;
  /** True for the first passkey: the setup signs this device in (spec §11.4). */
  readonly createSession: boolean;
}

export interface RegistrationOptionsRequest {
  readonly name: string;
  /** The setup token, only while no passkey exists or after a recovery (spec §11.4). */
  readonly setupToken?: string;
}

const Session = z.object({ session: z.object({ id: z.string() }) }).nullable();

/**
 * The browser's side of `/api/auth`: Better Auth's passkey and session routes and the own
 * routes for devices and passkey removal. Answers are checked against the schemas of
 * `@taube-bot/auth/contracts`. Only stores and the ceremonies call it.
 */
@Injectable({ providedIn: 'root' })
export class AuthApi {
  private readonly http = inject(HttpClient);

  setupStatus(): Promise<ApiResult<SetupStatus>> {
    return this.read(this.http.get(`${AUTH_API}/setup`), SetupStatus);
  }

  async hasSession(): Promise<ApiResult<boolean>> {
    const session = await this.read(this.http.get(`${AUTH_API}/get-session`), Session);
    return session.ok ? ok(session.value !== null) : session;
  }

  authenticationOptions(): Promise<ApiResult<PublicKeyCredentialRequestOptionsJSON>> {
    const call = this.http.get(`${PASSKEY_API}/generate-authenticate-options`);
    return this.read(call, RequestOptions);
  }

  verifyAuthentication(response: AuthenticationResponseJSON): Promise<ApiResult<unknown>> {
    return this.read(
      this.http.post(`${PASSKEY_API}/verify-authentication`, { response }),
      z.unknown(),
    );
  }

  registrationOptions({
    name,
    setupToken,
  }: RegistrationOptionsRequest): Promise<ApiResult<PublicKeyCredentialCreationOptionsJSON>> {
    const params = setupToken === undefined ? { name } : { name, context: setupToken };
    const call = this.http.get(`${PASSKEY_API}/generate-register-options`, { params });
    return this.read(call, CreationOptions);
  }

  verifyRegistration(body: RegistrationRequest): Promise<ApiResult<unknown>> {
    const { response, name, createSession } = body;
    const payload = createSession ? { response, name, createSession } : { response, name };
    return this.read(this.http.post(`${PASSKEY_API}/verify-registration`, payload), z.unknown());
  }

  listPasskeys(): Promise<ApiResult<Passkey[]>> {
    return this.read(this.http.get(`${PASSKEY_API}/list-user-passkeys`), z.array(Passkey));
  }

  renamePasskey(id: string, name: string): Promise<ApiResult<unknown>> {
    return this.read(this.http.post(`${PASSKEY_API}/update-passkey`, { id, name }), z.unknown());
  }

  removePasskey(id: string): Promise<ApiResult<unknown>> {
    return this.read(
      this.http.delete(`${AUTH_API}/passkeys/${encodeURIComponent(id)}`),
      z.unknown(),
    );
  }

  listDevices(): Promise<ApiResult<Device[]>> {
    return this.read(this.http.get(`${AUTH_API}/devices`), z.array(Device));
  }

  signOutDevice(id: string): Promise<ApiResult<unknown>> {
    return this.read(
      this.http.delete(`${AUTH_API}/devices/${encodeURIComponent(id)}`),
      z.unknown(),
    );
  }

  signOutAllDevices(): Promise<ApiResult<unknown>> {
    return this.read(this.http.delete(`${AUTH_API}/devices`), z.unknown());
  }

  /** Runs a request and checks its answer; a failure becomes an error code, never a throw. */
  private async read<Schema extends z.ZodType>(
    call: Observable<unknown>,
    schema: Schema,
  ): Promise<ApiResult<z.output<Schema>>> {
    try {
      return parseInput(schema, await firstValueFrom(call));
    } catch (error) {
      return err(failureCode(error));
    }
  }
}
