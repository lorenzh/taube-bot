import type { RfbMode } from './rfb-filter';

export interface Geometry {
  readonly width: number;
  readonly height: number;
}

export interface DesktopSettings {
  readonly geometry: Geometry;
  readonly idleMinutes: number;
}

export interface DesktopArgs extends DesktopSettings {
  readonly mode: RfbMode;
}

const SIZE = { min: 640, maxWidth: 3840, maxHeight: 2160 } as const;
const IDLE = { min: 1, max: 1440 } as const;
const MODES: readonly string[] = ['view', 'control'] satisfies RfbMode[];

function geometry(text: string | undefined): Geometry | undefined {
  const match = /^(\d{3,4})x(\d{3,4})$/.exec(text ?? '');
  if (!match) return undefined;
  const width = Number(match[1]);
  const height = Number(match[2]);
  const fits = width <= SIZE.maxWidth && height <= SIZE.maxHeight;
  return fits && width >= SIZE.min && height >= SIZE.min / 2 ? { width, height } : undefined;
}

function idle(text: string | undefined): number | undefined {
  if (!/^\d{1,4}$/.test(text ?? '')) return undefined;
  const minutes = Number(text);
  return minutes >= IDLE.min && minutes <= IDLE.max ? minutes : undefined;
}

function settings(size: string | undefined, minutes: string | undefined) {
  const parsed = { geometry: geometry(size), idleMinutes: idle(minutes) };
  return parsed.geometry && parsed.idleMinutes
    ? { geometry: parsed.geometry, idleMinutes: parsed.idleMinutes }
    : undefined;
}

/** `desktop <view|control> <WxH> <idle minutes>`, the argv the server execs. */
export function parseDesktopArgs(argv: readonly string[]): DesktopArgs | undefined {
  const [command, mode, size, minutes, ...rest] = argv;
  if (command !== 'desktop' || rest.length > 0 || !MODES.includes(mode ?? '')) return undefined;
  const parsed = settings(size, minutes);
  return parsed && { mode: mode as RfbMode, ...parsed };
}

/** `supervise <WxH> <idle minutes>`, started only by taube-live itself. */
export function parseSuperviseArgs(argv: readonly string[]): DesktopSettings | undefined {
  const [command, size, minutes, ...rest] = argv;
  return command === 'supervise' && rest.length === 0 ? settings(size, minutes) : undefined;
}
