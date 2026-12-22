import { Injectable } from '@angular/core';
import type { Translation, TranslocoLoader } from '@jsverse/transloco';
import { Language } from '@taube-bot/shared/contracts';
import { type Observable, of, from } from 'rxjs';
import { de } from './translations/de';

/**
 * Keep the fallback language synchronous. The service worker also caches the English chunk.
 */
@Injectable()
export class BundledLoader implements TranslocoLoader {
  getTranslation(language: string): Observable<Translation> {
    return Language.parse(language) === 'en'
      ? from(import('./translations/en').then((m) => m.en))
      : of(de);
  }
}
