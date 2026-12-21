import type { TaubeSessionId } from '@taube-bot/shared/contracts';
import type { FailureCause, StartId, TurnAbortReason } from './container-status';

/**
 * Work that a transition asks for, as data. The supervisor handles slots, retry timers and
 * the idle timer itself; the container control (T34) carries out the rest under the agent's
 * mutex, in the given order.
 */
export type ContainerEffect =
  /** Ask the supervisor for one of the `maxRunning` slots (spec §8.4). */
  | { readonly type: 'requestSlot' }
  /**
   * Create or reuse the container, start it and run Taube configuration and setup. Every
   * event of this start carries `startId`.
   */
  | { readonly type: 'startContainer'; readonly startId: StartId }
  /** Revoke the container token, then stop the container (spec §2.1). */
  | { readonly type: 'stopContainer' }
  /** Send the next queue entry as the main agent's turn. */
  | { readonly type: 'runNextTurn' }
  /**
   * Mark the running turn "abgebrochen"; for `user` and `time-limit` stop it first with
   * `taube sessions stop` (spec §2.1).
   */
  | { readonly type: 'abortRunningTurn'; readonly reason: TurnAbortReason }
  /** Mark these sub-agents "abgebrochen", without feedback entries (spec §2.3). */
  | { readonly type: 'abortSubagents'; readonly subagents: readonly TaubeSessionId[] }
  /** Stop a sub-agent that ran past its time limit: "abgebrochen (Zeitlimit)" (spec §9.5). */
  | { readonly type: 'stopSubagent'; readonly subagent: TaubeSessionId }
  /** Set the `subagent` entry that just fell due to `verworfen` (spec §2.3). */
  | { readonly type: 'discardEntry' }
  /** Set waiting `subagent` entries to `verworfen`: their container is gone (spec §2.3). */
  | { readonly type: 'discardWaitingSubagentEntries' }
  | { readonly type: 'scheduleRetry'; readonly attempt: number; readonly delayMs: number }
  | { readonly type: 'cancelRetry' }
  /** Push "Agent X startet nicht: Ursache" (spec §2.2). */
  | { readonly type: 'notifyPush'; readonly cause: FailureCause }
  /** Store now as the agent's last activity and restart its idle timer (spec §2.1). */
  | { readonly type: 'resetIdle' };

export type ContainerEffectType = ContainerEffect['type'];
