import { InjectionToken, type Type } from '@angular/core';
/** The app wires another domain's request cards into the chat. */
export const VAULT_REQUESTS = new InjectionToken<Type<unknown>>('VAULT_REQUESTS');
