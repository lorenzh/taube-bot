import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import type { Proposal, ProposalDecision } from '@taube-bot/agents/contracts';
import { ProposalApi } from '@taube-bot/chat/web-data-access';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { switchMap } from 'rxjs';

@Component({
  selector: 'ta-proposal-cards',
  imports: [TranslocoPipe, HlmButton],
  templateUrl: './proposal-cards.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProposalCards {
  private readonly api = inject(ProposalApi);
  protected readonly query = signal({ offset: 0 });
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);
  protected readonly pending = toSignal(
    toObservable(this.query).pipe(switchMap(({ offset }) => this.api.pending(offset))),
  );
  protected readonly prefix = 'chat.proposal.';
  protected preview({ change }: Proposal) {
    if ('text' in change) return change.text;
    const fields = 'fields' in change ? change.fields : {};
    if ('agentId' in change) return JSON.stringify({ id: change.agentId, ...fields }, null, 2);
    return JSON.stringify(fields, null, 2);
  }
  protected async decide(id: number, decision: ProposalDecision) {
    this.busy.set(true);
    this.failed.set(!(await this.api.decide(id, decision)));
    this.busy.set(false);
    this.query.set({ offset: 0 });
  }
}
