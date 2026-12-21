import { Injectable } from '@angular/core';
import type { Translation, TranslocoLoader } from '@jsverse/transloco';
import { Language } from '@taube-bot/shared/contracts';
import { type Observable, of } from 'rxjs';
import { TRANSLATIONS } from './translations';

/**
 * Serves the root translations from the bundle instead of over HTTP: they are small, the first
 * render needs them at once, and they work offline. Domain scopes bring their own loaders.
 */
@Injectable()
export class BundledLoader implements TranslocoLoader {
  getTranslation(language: string): Observable<Translation> {
    return of(TRANSLATIONS[Language.parse(language)]);
  }
}
