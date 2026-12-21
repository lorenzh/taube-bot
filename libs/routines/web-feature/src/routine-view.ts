import { InjectionToken, type Signal } from '@angular/core';
import type { FormatSettings } from '@taube-bot/shared/contracts';
import { formatDateTime } from '@taube-bot/shared/util';

export const ROUTINE_FORMATS = new InjectionToken<Signal<FormatSettings>>('ROUTINE_FORMATS');
const statuses = ['running', 'done', 'failed', 'skipped'];

export function statusLabel(status: string) {
  return 'routines.status.' + (statuses.includes(status) ? status : 'unknown');
}

export function historyTime(at: string, serverTimeZone: string, settings: FormatSettings) {
  return formatDateTime(at, { ...settings, serverTimeZone });
}

export function scheduleTime(at: string | null, zone: string, settings: FormatSettings) {
  return at ? historyTime(at, zone, { ...settings, displayTimeZone: 'server' }) : '—';
}
