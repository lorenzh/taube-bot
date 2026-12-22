import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { SkillBundle, SkillHit } from '@taube-bot/agents/contracts/skills';
import { SkillsApi } from '@taube-bot/chat/web-data-access/skills';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { HlmInput } from '@taube-bot/shared/helm/input';
import { SkillFiles, SkillStatus } from './shared';

@Component({
  selector: 'ta-skill-discover',
  imports: [HlmButton, HlmInput, TranslocoPipe, SkillFiles, SkillStatus],
  providers: [SkillsApi],
  templateUrl: './discover.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Discover {
  readonly scope = input.required<string>();
  readonly changed = output<void>();
  protected readonly api = inject(SkillsApi);
  protected readonly hits = signal<SkillHit[] | null>(null);
  protected readonly selected = signal<SkillHit[]>([]);
  protected readonly installed = signal<SkillHit[]>([]);
  protected readonly preview = signal<SkillBundle | null>(null);
  protected async find(value: string, search: boolean) {
    this.preview.set(null);
    this.hits.set(null);
    this.selected.set([]);
    this.installed.set([]);
    const result = await this.api.send(
      search
        ? { action: 'search', query: value.trim() }
        : { action: 'inspect', source: value.trim() },
    );
    if (result) this.hits.set(result.hits ?? []);
  }
  protected toggle(hit: SkillHit) {
    this.selected.update((list) =>
      list.includes(hit) ? list.filter((h) => h !== hit) : [...list, hit],
    );
  }
  protected async inspect(hit: SkillHit) {
    const { source, name, ref } = hit;
    this.preview.set(null);
    const result = await this.api.send({ action: 'inspect', source, name, ref: ref || undefined });
    if (!result?.bundle) return;
    const data = result.bundle;
    this.preview.set(data);
    this.hits.update((list) => list?.map((h) => (h === hit ? data : h)) ?? null);
    this.selected.update((list) => list.map((h) => (h === hit ? data : h)));
  }
  protected async install() {
    for (const hit of this.selected()) {
      const { source, name, ref } = hit;
      if (!(await this.api.send({ action: 'install', scope: this.scope(), source, name, ref })))
        break;
      this.installed.update((list) => [...list, hit]);
      this.toggle(hit);
    }
    if (this.installed().length) this.changed.emit();
  }
}
