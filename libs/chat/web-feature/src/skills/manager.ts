import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
  type OnInit,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronLeft } from '@ng-icons/lucide';
import type { SkillItem } from '@taube-bot/agents/contracts/skills';
import { AgentIdParam } from '@taube-bot/chat/contracts';
import { SkillsApi } from '@taube-bot/chat/web-data-access/skills';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { HlmInput } from '@taube-bot/shared/helm/input';
import { pageHost } from '../memory/common';
import { provideSkillTexts } from './texts';
import { Item, type Draft } from './item';
import { SkillStatus } from './shared';
import { Discover } from './discover';
import { SkillProposals } from './proposals';

@Component({
  selector: 'ta-skill-manager',
  imports: [
    HlmButton,
    HlmInput,
    TranslocoPipe,
    RouterLink,
    NgIcon,
    Item,
    SkillStatus,
    Discover,
    SkillProposals,
  ],
  providers: [SkillsApi, provideIcons({ lucideChevronLeft })],
  templateUrl: './manager.html',
  host: pageHost,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Manager implements OnInit {
  readonly scope = input.required<string>();
  protected readonly global = computed(() => this.scope() === '@global');
  protected readonly queryParams = computed(() => (this.global() ? { area: 'server' } : null));
  protected readonly api = inject(SkillsApi);
  protected readonly entries = signal<SkillItem[] | null>(null);
  protected readonly draft = signal<Draft | null>(null);
  protected readonly discover = signal(false);
  protected readonly query = signal('');
  protected readonly filtered = computed(() => {
    const term = this.query().toLowerCase().trim();
    return this.entries()?.filter((item) =>
      [item.name, item.description, item.source].some((value) =>
        value.toLowerCase().includes(term),
      ),
    );
  });
  ngOnInit() {
    void this.list();
  }
  protected async list() {
    const data = await this.api.send({ action: 'list', scope: this.scope() });
    if (data) this.entries.set(data.items ?? []);
  }
  protected create() {
    this.draft.set({ name: '', content: '---\nname: \ndescription: \n---\n\n' });
  }
  protected async save(name: string, content: string) {
    const version = this.draft()?.version;
    if (
      !(await this.api.send({
        action: 'save',
        scope: this.scope(),
        name: name.trim(),
        content,
        version,
      }))
    )
      return;
    this.draft.set(null);
    this.query.set('');
    await this.list();
  }
}

@Component({
  selector: 'ta-skills-page',
  imports: [Manager, TranslocoPipe],
  providers: [provideSkillTexts()],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (scope(); as value) {
      @for (key of [value]; track key) {
        <ta-skill-manager [scope]="value" />
      }
    } @else {
      <p role="alert">{{ 'skills.invalid' | transloco }}</p>
    }`,
})
export default class SkillsPage {
  readonly id = input<string>();
  protected readonly scope = computed(() =>
    this.id() === undefined ? '@global' : AgentIdParam.safeParse(this.id()).data,
  );
}
