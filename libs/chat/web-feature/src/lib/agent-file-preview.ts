import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronRight } from '@ng-icons/lucide';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import type { Agent } from '@taube-bot/agents/contracts';
import { SourceView } from '@taube-bot/chat/web-ui';

const PREVIEW_LENGTH = 256;
const PREVIEW_LINES = 2;
const setupMessages = {
  ok: 'chat.settings.emptySetup',
  'not-a-file': 'chat.settings.setupNotFile',
  'too-large': 'chat.settings.setupTooLarge',
};

function excerpt(text: string) {
  return text.trim().slice(0, PREVIEW_LENGTH).split(/\r?\n/, PREVIEW_LINES).join('\n');
}

@Component({
  selector: 'ta-agent-file-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, RouterLink, SourceView, TranslocoPipe],
  providers: [provideIcons({ lucideChevronRight })],
  templateUrl: './agent-file-preview.html',
  host: { class: 'block divide-y overflow-hidden rounded-xl border' },
})
export class AgentFilePreview {
  readonly agent = input.required<Agent>();
  protected readonly files = computed(() => {
    const agent = this.agent();
    return [
      {
        path: 'instructions',
        label: 'chat.settings.instructions',
        language: 'markdown',
        text: excerpt(agent.instruction),
        fallback: 'chat.settings.emptyInstructions',
        error: false,
      },
      {
        path: 'setup',
        label: 'chat.settings.setup',
        language: 'bash',
        text: excerpt(agent.setupScript),
        fallback: setupMessages[agent.setupScriptState],
        error: agent.setupScriptState !== 'ok',
      },
    ] as const;
  });
}
