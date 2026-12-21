import { ChangeDetectorRef, inject, Pipe, type PipeTransform } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslocoService } from '@jsverse/transloco';
import { DEFAULT_LANGUAGE, ERRORS_KEY, UNKNOWN_ERROR_KEY } from './i18n.constants';

/** Translation key of an error code from a domain's error catalog, e.g. `errors.db.migration-failed`. */
export function errorMessageKey(code: string): string {
  return `${ERRORS_KEY}.${code}`;
}

/**
 * The message for an error code the server sent (spec §10.4). A code without a translation,
 * for example from a newer server, shows a general text with the raw code.
 */
export function translateError(transloco: TranslocoService, code: string): string {
  const key = errorMessageKey(code);
  const languages = [transloco.getActiveLang(), DEFAULT_LANGUAGE];
  const known = languages.some((language) => key in transloco.getTranslation(language));
  return known ? transloco.translate(key) : transloco.translate(UNKNOWN_ERROR_KEY, { code });
}

/** `{{ code | errorMessage }}`: the translated message of an error code in the active language. */
@Pipe({ name: 'errorMessage', pure: false })
export class ErrorMessagePipe implements PipeTransform {
  private readonly transloco = inject(TranslocoService);

  constructor() {
    // Loads the active language and marks the OnPush view whenever its translation arrives,
    // because an impure pipe runs only when its view is checked.
    const changes = inject(ChangeDetectorRef);
    this.transloco
      .selectTranslation()
      .pipe(takeUntilDestroyed())
      .subscribe(() => changes.markForCheck());
  }

  transform(code: string): string {
    return translateError(this.transloco, code);
  }
}
