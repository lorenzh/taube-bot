import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Chat of one agent. Placeholder until the chat exists (T42). */
@Component({
  selector: 'ta-chat-page',
  template: `
    <section class="p-4">
      <h2 class="text-xl font-semibold">Chat</h2>
      <p class="text-muted-foreground">Agent {{ id() }}</p>
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class ChatPage {
  /** Route parameter `:id`. */
  readonly id = input.required<string>();
}
