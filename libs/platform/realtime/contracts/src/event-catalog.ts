import type * as z from 'zod';

/** Payload schema per event type, e.g. `{ 'settings.changed': SettingsChanged }`. */
export type EventCatalog = Readonly<Record<string, z.ZodType>>;

/** Event types of a catalog. */
export type EventType<Catalog extends EventCatalog> = keyof Catalog & string;

/** A checked event of a catalog, as the client hands it on. */
export type RealtimeEvent<Catalog extends EventCatalog> = {
  readonly [Type in EventType<Catalog>]: {
    readonly seq: number;
    readonly type: Type;
    readonly payload: z.output<Catalog[Type]>;
  };
}[EventType<Catalog>];
