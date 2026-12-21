/** The part of the browser's `trustedTypes` that this app uses; TypeScript's DOM types have none. */
export interface TrustedTypesFactory {
  createPolicy(name: string, rules: TrustedTypeRules): unknown;
}

export interface TrustedTypeRules {
  createHTML?(input: string): string;
  createScriptURL?(input: string, type?: string, sink?: string): string;
}

/** The factory of the page, or `undefined` in a browser without Trusted Types. */
export function pageTrustedTypes(): TrustedTypesFactory | undefined {
  return (globalThis as { trustedTypes?: TrustedTypesFactory }).trustedTypes;
}
