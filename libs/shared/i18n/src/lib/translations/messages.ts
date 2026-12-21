/**
 * The shape of a translation: the German texts with every text widened to `string`. Each other
 * language is typed with it, so a key missing in one language fails the type check.
 */
export type Messages<T> = {
  readonly [K in keyof T]: T[K] extends string ? string : Messages<T[K]>;
};
