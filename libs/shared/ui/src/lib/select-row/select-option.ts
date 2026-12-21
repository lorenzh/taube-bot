/** One choice of a select row: the stored value, its name and a short explanation. */
export interface SelectOption<T extends string = string> {
  readonly value: T;
  readonly label: string;
  readonly description: string;
}
