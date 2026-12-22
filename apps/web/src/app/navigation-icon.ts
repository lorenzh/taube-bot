import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideSearch, lucideSettings } from '@ng-icons/lucide';

/** Keep the shared Lucide chunk off the critical path of pages with their own header. */
@Component({
  selector: 'ta-navigation-icon',
  imports: [NgIcon],
  providers: [provideIcons({ lucideSearch, lucideSettings })],
  template: '<ng-icon [name]="name()" aria-hidden="true"/>',
  host: { class: 'flex' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NavigationIcon {
  readonly name = input.required<string>();
}
