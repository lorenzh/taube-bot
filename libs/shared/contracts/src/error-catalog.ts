/**
 * Error codes of one domain, kept as an `as const` object in the domain's
 * `contracts` library. Every code starts with the domain name, so codes stay
 * unique across domains and the app can map them to translation keys.
 *
 * @example
 * export const AGENTS_ERROR = {
 *   notFound: 'agents.not-found',
 * } as const satisfies ErrorCatalog<'agents'>;
 * export type AgentsErrorCode = ErrorCode<typeof AGENTS_ERROR>;
 */
export type ErrorCatalog<Domain extends string> = Readonly<Record<string, `${Domain}.${string}`>>;

/** Union of the codes in a catalog. */
export type ErrorCode<Catalog extends ErrorCatalog<string>> = Catalog[keyof Catalog];
