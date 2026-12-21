import { DOCUMENT } from '@angular/common';
import { inject, signal, type Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { fromEvent, map, merge } from 'rxjs';

/**
 * Whether the browser says it is online. A device that is offline cannot send a message, so
 * the chat locks its input instead of letting a request fail. Call it in an injection context.
 */
export function injectOnline(): Signal<boolean> {
  const win = inject(DOCUMENT).defaultView;
  if (win === null) return signal(true);
  const changes = merge(
    fromEvent(win, 'online').pipe(map(() => true)),
    fromEvent(win, 'offline').pipe(map(() => false)),
  );
  return toSignal(changes, { initialValue: win.navigator.onLine });
}
