import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { SkillBundle } from '@taube-bot/agents/contracts/skills';
import { SkillsApi } from '@taube-bot/chat/web-data-access/skills';

@Component({
  selector: 'ta-skill-files',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: ` @let data = bundle();
    <p class="text-muted-foreground text-xs">{{ data.source }} · {{ data.ref }}</p>
    @for (file of data.files; track file.path) {
      <details class="mt-2 rounded-md border" [open]="file.path === 'SKILL.md'">
        <summary class="cursor-pointer p-3 font-mono text-xs">{{ file.path }}</summary>
        <pre class="bg-muted max-h-80 overflow-auto p-3 text-xs whitespace-pre-wrap">{{
          file.content
        }}</pre>
      </details>
    }`,
})
export class SkillFiles {
  readonly bundle = input.required<SkillBundle>();
}

@Component({
  selector: 'ta-skill-status',
  imports: [TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (api.error(); as error) {
      <p role="alert" class="text-destructive py-2 text-sm">{{ message(error) | transloco }}</p>
    } @else if (api.busy()) {
      <p role="status" class="text-muted-foreground py-2 text-sm">
        {{ 'skills.loading' | transloco }}
      </p>
    }`,
})
export class SkillStatus {
  protected readonly api = inject(SkillsApi);
  protected message(key: string) {
    return 'skills.' + key;
  }
}
