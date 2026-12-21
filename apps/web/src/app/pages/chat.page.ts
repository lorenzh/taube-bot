import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';

/** Chat of one agent. Placeholder until the chat exists (T42). */
@Component({
  selector: 'ta-chat-page',
  imports: [TranslocoPipe],
  template: `
    <section class="p-4">
      <h2 class="text-xl font-semibold">{{ 'chatPage.heading' | transloco }}</h2>
      <p class="text-muted-foreground">{{ 'chatPage.agent' | transloco: { id: id() } }}</p>
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class ChatPage {
  /** Route parameter `:id`. */
  readonly id = input.required<string>();
}
