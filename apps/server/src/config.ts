/** Port of the app API inside the `edge` network (spec §1). */
export const DEFAULT_PORT = 8080;

export function readPort(env: Record<string, string | undefined>): number {
  const value = Number(env['PORT']);
  return Number.isInteger(value) && value > 0 ? value : DEFAULT_PORT;
}
