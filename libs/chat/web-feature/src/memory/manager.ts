import {
  ChangeDetectionStrategy,
  output,
  Component,
  computed,
  inject,
  input,
  signal,
  type OnInit,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  AgentIdParam,
  ChatMessageId,
  MemoryCommand,
  type MemoryItem,
} from '@taube-bot/chat/contracts';
import { ChatApi, MemoryApi } from '@taube-bot/chat/web-data-access';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { HlmInput } from '@taube-bot/shared/helm/input';
import { MemoryHeader, MemoryStatus, pageHost } from './common';
import { provideMemoryTexts } from './texts';
import { Item } from './item';
import { MemoryPolicy } from './policy';

type Draft = Extract<MemoryCommand, { action: 'save' }>;
@Component({
  selector: 'ta-memory-results',
  imports: [TranslocoPipe, Item, HlmButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './memory-results.html',
})
class MemoryResults {
  readonly scope = input.required<string>();
  readonly entries = input.required<MemoryItem[]>();
  readonly next = input<number | null>(null);
  readonly edited = output<MemoryItem>();
  readonly changed = output<MemoryCommand>();
  readonly more = output<number>();
  protected readonly api = inject(MemoryApi);
}
@Component({
  selector: 'ta-memory-manager',
  imports: [
    HlmButton,
    HlmInput,
    TranslocoPipe,
    RouterLink,
    MemoryStatus,
    MemoryResults,
    MemoryPolicy,
    MemoryHeader,
  ],
  providers: [MemoryApi],
  templateUrl: './manager.html',
  host: pageHost,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Manager implements OnInit {
  protected messageKey(key: string) {
    return 'memory.' + key;
  }

  readonly scope = input.required<string>();
  readonly message = input<string>();
  protected readonly heading = computed(() => (this.agent() ? 'memories' : 'globalTitle'));
  protected readonly back = computed(() =>
    this.agent() ? '/agents/' + this.agent() + '/settings' : '/settings',
  );
  protected readonly agent = computed(() =>
    this.scope() === '@global' ? undefined : AgentIdParam.parse(this.scope()),
  );
  protected readonly api = inject(MemoryApi);
  private readonly chat = inject(ChatApi);
  protected readonly tabs = ['active', 'pending', 'archived'] as const;
  protected readonly status = signal<MemoryItem['status']>('active');
  protected readonly query = signal('');
  protected readonly entries = signal<MemoryItem[]>([]);
  protected readonly next = signal<number | null>(null);
  protected readonly draft = signal<Draft | null>(null);
  protected readonly invalid = computed(() => !MemoryCommand.safeParse(this.draft()).success);
  protected readonly saved = signal(false);
  async ngOnInit() {
    const agent = this.agent();
    if (!this.message() || !agent) return this.list();
    const id = ChatMessageId.safeParse(Number(this.message()));
    if (!id.success) {
      this.api.error.set('invalid');
      return;
    }
    this.api.busy.set(true);
    const result = await this.chat.message(agent, id.data);
    this.api.busy.set(false);
    if (result.ok) this.draft.set({ ...this.empty(), text: result.value.text, sourceId: id.data });
    else this.api.error.set('missing');
  }
  private empty(): Draft {
    return { action: 'save', scope: this.scope(), key: '', text: '', pinned: false };
  }
  protected edit(item?: MemoryItem) {
    this.api.error.set(null);
    this.saved.set(false);
    if (!item) {
      this.draft.set(this.empty());
      return;
    }
    const { key, text, pinned, id, version, sourceId } = item;
    this.draft.set({
      ...this.empty(),
      key,
      text,
      pinned,
      id,
      version,
      sourceId: sourceId ?? undefined,
    });
  }
  protected patch(fields: Partial<Draft>) {
    this.draft.update((value) => (value ? { ...value, ...fields } : null));
  }
  protected async list(status = this.status(), offset = 0, query = this.query()) {
    const result = await this.api.memories({
      action: 'list',
      scope: this.scope(),
      status,
      query,
      offset,
    });
    if (!result) return;
    this.status.set(status);
    this.query.set(query);
    this.entries.update((old) => (offset ? [...old, ...result.items] : result.items));
    this.next.set(result.nextOffset);
  }
  protected cancel() {
    this.draft.set(null);
    void this.list();
  }
  protected async submit(command: MemoryCommand) {
    this.saved.set(false);
    if (!(await this.api.memories(command))) return;
    this.draft.set(null);
    this.saved.set(true);
    this.entries.set([]);
    this.next.set(null);
    if (command.action === 'save') await this.list('active', 0, '');
    else await this.list();
  }
}

@Component({
  selector: 'ta-memory-page',
  imports: [Manager, TranslocoPipe],
  providers: [provideMemoryTexts()],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (scope(); as value) {
      @for (key of [value + '?' + messageId()]; track key) {
        <ta-memory-manager [scope]="value" [message]="messageId()" />
      }
    } @else {
      <p role="alert">{{ 'memory.invalid' | transloco }}</p>
    }`,
})
export default class MemoryPage {
  readonly id = input<string>();
  readonly messageId = input<string>();
  protected readonly scope = computed(() =>
    this.id() === undefined ? '@global' : AgentIdParam.safeParse(this.id()).data,
  );
}
