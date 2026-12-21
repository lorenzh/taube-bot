import type * as z from 'zod';

/**
 * Types a schema as a type of `@losoft/taube/contract`. The schemas check the fields
 * this library relies on and let the rest through (`looseObject`), because the contract
 * tells readers to ignore fields and variants they do not know. Zod cannot express the
 * contract's optional fields (`exactOptionalPropertyTypes`) or its open variants, so
 * this is the one place that vouches for the whole type.
 */
export function contractSchema<Contract>(schema: z.ZodType): z.ZodType<Contract> {
  return schema as unknown as z.ZodType<Contract>;
}
