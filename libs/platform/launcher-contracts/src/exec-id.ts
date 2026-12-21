import * as z from 'zod';
import { ContainerName } from './container-name';

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;
const EXEC_ID = new RegExp(`^([a-z0-9-]+)\\.(${UUID.source})$`);

/**
 * ID of one exec: the container name, a dot and a random UUID. It names the
 * container, so `kill` works without launcher state, also after a restart.
 */
export const ExecId = z
  .string()
  .regex(EXEC_ID)
  .refine((id) => ContainerName.safeParse(id.split('.')[0]).success, 'not a managed container')
  .brand<'ExecId'>();
export type ExecId = z.infer<typeof ExecId>;

export function execIdFor(name: ContainerName, uuid: string): ExecId {
  return ExecId.parse(`${name}.${uuid}`);
}

export function execContainer(id: ExecId): ContainerName {
  return ContainerName.parse(id.slice(0, id.indexOf('.')));
}
