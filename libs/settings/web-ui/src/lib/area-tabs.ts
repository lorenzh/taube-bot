import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/** One area of the settings page: a stable ID and the text the tab shows. */
export interface SettingsArea<Id extends string = string> {
  readonly id: Id;
  readonly label: string;
}

/**
 * Tabs to switch between the areas of one page (E73, E75): "This device" and "Server".
 * Tabs are for areas only; a choice from fixed values is a `ta-select-row`.
 */
@Component({
  selector: 'ta-area-tabs',
  templateUrl: './area-tabs.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AreaTabs<Id extends string> {
  readonly areas = input.required<readonly SettingsArea<Id>[]>();
  readonly active = input.required<Id>();
  /** What the tab list is called for assistive technology, e.g. "Bereich". */
  readonly label = input.required<string>();
  readonly selected = output<Id>();
}
