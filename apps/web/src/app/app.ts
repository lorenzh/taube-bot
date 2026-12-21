import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideSettings } from '@ng-icons/lucide';
import { HlmButton } from '@taube-bot/shared/helm/button';

@Component({
  imports: [RouterOutlet, RouterLink, NgIcon, HlmButton, TranslocoPipe],
  providers: [provideIcons({ lucideSettings })],
  selector: 'ta-root',
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {}
