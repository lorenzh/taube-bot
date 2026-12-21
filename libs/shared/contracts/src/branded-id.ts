import * as z from 'zod';

/**
 * Schema for a string ID with a compile-time brand, so IDs of different kinds
 * cannot be mixed up. Only parsing produces a branded value (spec §10.4).
 */
export function brandedId<const Brand extends string>(brand: Brand) {
  return z.string().min(1, `${brand} must not be empty`).brand<Brand>();
}
