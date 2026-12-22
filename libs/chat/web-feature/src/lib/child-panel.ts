import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronLeft } from '@ng-icons/lucide';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { ChildView } from './child-view';
import { ChildList } from './child-list';

@Component({
  selector: 'ta-child-panel',
  providers: [provideIcons({ lucideChevronLeft })],
  imports: [NgIcon, RouterLink, TranslocoPipe, HlmButton, ChildView, ChildList],
  templateUrl: './child-panel.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChildPanel {
  readonly ready = input.required<boolean>();
  readonly id = input.required<string>();
  readonly name = input.required<string>();
  readonly child = input<string | null>();
}
