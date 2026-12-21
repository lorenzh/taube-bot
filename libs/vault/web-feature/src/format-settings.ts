import { computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoService } from '@jsverse/transloco';
import {
  DEFAULT_FORMAT_PREFERENCES,
  type FormatSettings,
  Language,
} from '@taube-bot/shared/contracts';
import { getSystemTimeZone } from '@taube-bot/shared/util';
import { map } from 'rxjs';

/**
 * Format settings for dates on the vault pages: the active language, the time zone of this
 * device. The device's own formats (spec §11.3) replace this once the settings domain
 * provides them; the dates here are a display, never a value to compare. The auth library has a copy of this: a domain may not import another domain's web code.
 * Call it in an injection context.
 */
export function injectFormatSettings() {
  const transloco = inject(TranslocoService);
  const language = toSignal(transloco.langChanges$.pipe(map((active) => Language.parse(active))), {
    initialValue: Language.parse(transloco.getActiveLang()),
  });
  const zone = getSystemTimeZone();
  return computed<FormatSettings>(() => ({
    ...DEFAULT_FORMAT_PREFERENCES,
    language: language(),
    displayTimeZone: 'device',
    serverTimeZone: zone,
  }));
}
