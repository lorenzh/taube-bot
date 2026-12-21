type DefinedOnly<Input> = { [Key in keyof Input]?: Exclude<Input[Key], undefined> };

/** Drops keys whose value is `undefined`, so an optional input becomes a set of changes. */
export function definedOnly<Input extends object>(input: Input): DefinedOnly<Input> {
  return Object.fromEntries(
    Object.entries(input).filter(([, value]) => value !== undefined),
  ) as DefinedOnly<Input>;
}
