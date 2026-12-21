import {
  followUpArgv,
  newSessionArgv,
  type FollowUpInput,
  type NewSessionInput,
} from '../argv/dispatch';
import { parseDispatchReceipt, type DispatchReceipt } from '../parse/receipts';
import type { TaubeResult } from '../result';
import type { Launcher } from '../run/execute';
import { runParsed } from '../run/parsed';

export interface DispatchCalls {
  /** Registers a new session; the prompt goes to stdin. The receipt holds its Taube ID. */
  dispatchNew(
    input: NewSessionInput & { readonly prompt: string },
  ): Promise<TaubeResult<DispatchReceipt>>;
  /** A message in an existing session; the receipt holds the new Taube ID of the chain. */
  dispatchFollowUp(
    input: FollowUpInput & { readonly prompt: string },
  ): Promise<TaubeResult<DispatchReceipt>>;
}

export function dispatchCalls(launcher: Launcher): DispatchCalls {
  return {
    dispatchNew: ({ prompt, ...input }) =>
      runParsed(
        launcher,
        { agentId: input.agentId, argv: newSessionArgv(input), stdin: prompt },
        parseDispatchReceipt,
      ),
    dispatchFollowUp: ({ prompt, ...input }) =>
      runParsed(
        launcher,
        { agentId: input.agentId, argv: followUpArgv(input), stdin: prompt },
        parseDispatchReceipt,
      ),
  };
}
