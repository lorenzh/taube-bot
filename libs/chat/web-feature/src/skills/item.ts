import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { SkillItem, SkillBundle, SkillsCommand } from '@taube-bot/agents/contracts/skills';
import { SkillsApi } from '@taube-bot/chat/web-data-access/skills';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { injectDisplay } from '../memory/common';
import { SkillFiles, SkillStatus } from './shared';

export interface Draft {
  name: string;
  content: string;
  version?: number | undefined;
}

@Component({
  selector: 'ta-skill-actions',
  imports: [HlmButton, TranslocoPipe],
  templateUrl: './actions.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Actions {
  readonly entry = input.required<SkillItem>();
  readonly inspect = output<'read' | 'edit' | 'history'>();
  readonly changeSkill = output<'disable' | 'enable'>();
  readonly preview = output<void>();
  readonly remove = output<void>();
  protected readonly allowEdit = computed(
    () => this.entry().source === '@local' || this.entry().inherited,
  );
}
@Component({
  selector: 'ta-skill-history',
  imports: [HlmButton, TranslocoPipe, SkillFiles],
  templateUrl: './history.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class History {
  readonly entry = input.required<SkillItem>();
  readonly history = input.required<SkillItem[]>();
  readonly previous = input.required<SkillBundle | null>();
  readonly compare = output<number>();
  readonly restore = output<number>();
  protected readonly display = injectDisplay();
}
@Component({
  selector: 'ta-skill-item',
  imports: [HlmButton, TranslocoPipe, SkillFiles, SkillStatus, Actions, History],
  providers: [SkillsApi],
  templateUrl: './item.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Item {
  readonly scope = input.required<string>();
  readonly entry = input.required<SkillItem>();
  readonly changed = output<void>();
  readonly edited = output<Draft>();
  protected readonly api = inject(SkillsApi);

  protected readonly files = signal<SkillBundle | null>(null);
  protected readonly previous = signal<SkillBundle | null>(null);
  protected readonly history = signal<SkillItem[]>([]);
  protected readonly deleting = signal(false);
  protected readonly candidate = signal<SkillBundle | null>(null);
  protected readonly origin = computed(() => {
    const { scope, overrides } = this.entry();
    if (scope === '@system') return 'skills.system';
    if (scope === '@global') return 'skills.global';
    return overrides ? 'skills.overrides' : 'skills.agent';
  });
  protected async inspect(action: 'read' | 'edit' | 'history') {
    const { name, version, inherited } = this.entry();
    const scope = this.scope();
    const data = await this.api.send({ action: 'get', scope, name, version });
    if (!data?.bundle) return;
    if (action === 'edit') {
      const content = data.bundle.files.find((f) => f.path === 'SKILL.md')?.content ?? '';
      this.edited.emit({ name, content, version: inherited ? undefined : version });
      return;
    }
    this.files.set(data.bundle);
    if (action !== 'history') return;
    const result = await this.api.send({ action: 'history', scope, name });
    if (result) this.history.set(result.items ?? []);
  }
  protected async compare(version: number) {
    const data = await this.api.send({
      action: 'get',
      scope: this.scope(),
      name: this.entry().name,
      version,
    });
    this.previous.set(data?.bundle ?? null);
  }
  protected async preview() {
    const { source, name } = this.entry();
    const data = await this.api.send({ action: 'inspect', source, name });
    this.candidate.set(data?.bundle ?? null);
  }
  protected async change(action: SkillsCommand['action'], version = this.entry().version) {
    const { name } = this.entry();
    const ref = action === 'update' ? this.candidate()?.ref : undefined;
    if (await this.api.send({ action, name, version, scope: this.scope(), ref })) {
      this.deleting.set(false);
      this.candidate.set(null);
      this.changed.emit();
    }
  }
}
