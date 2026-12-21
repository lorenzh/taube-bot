import { describe, expect, it } from 'bun:test';
import type { ExecClientFrame } from '@taube-bot/platform/launcher-client';
import { ExecId } from '@taube-bot/platform/launcher-contracts';
import { AgentId, ok } from '@taube-bot/shared/contracts';
import { TAUBE_ERROR } from '../error-codes.constants';
import { runCommand, type Launcher } from './execute';

const EXEC_ID = ExecId.parse('agent-research.00000000-0000-4000-8000-000000000001');

/** A launcher whose exec prints `frames`. */
function launcherOf(...frames: ExecClientFrame[]): Launcher {
  return {
    exec: async () =>
      ok({
        execId: EXEC_ID,
        frames: (async function* () {
          yield* frames;
        })(),
        input: async () => ok(undefined),
        kill: async () => ok(undefined),
      }),
  };
}

const command = { agentId: AgentId.parse('research'), argv: ['taube', 'dispatch'] };

describe('runCommand', () => {
  it('§2.4: a refused dispatch carries the failure code Taube prints on stdout', async () => {
    const failed = { sessionId: null, status: 'failed', failure: { code: 'request_id_conflict' } };
    const message = 'taube: Request ID x already exists for this dispatcher.\n';
    const launcher = launcherOf(
      { type: 'output', stream: 'stdout', data: JSON.stringify(failed) },
      { type: 'output', stream: 'stderr', data: message },
      { type: 'exit', exitCode: 1 },
    );

    expect(await runCommand(launcher, command)).toEqual({
      ok: false,
      code: TAUBE_ERROR.commandFailed,
      exitCode: 1,
      stderr: message,
      failureCode: 'request_id_conflict',
    });
  });

  it('§2.4: a follow-up sent without a receipt says its delivery is unknown', async () => {
    // printPreflightFailure of Taube 0.8.1 for FollowUpReceiptUnknown: no failure code.
    const failed = {
      sessionId: null,
      promptDelivered: null,
      resultFile: null,
      resultFileSource: null,
      reportedModelSource: 'unavailable',
      status: 'failed',
      exitCode: 1,
      error: 'No queue receipt was received; delivery is unknown.',
      errorCode: 'preflight_failed',
      text: '',
    };
    const message = 'taube: No queue receipt was received; delivery is unknown.\n';
    const launcher = launcherOf(
      { type: 'output', stream: 'stdout', data: `${JSON.stringify(failed)}\n` },
      { type: 'output', stream: 'stderr', data: message },
      { type: 'exit', exitCode: 1 },
    );

    expect(await runCommand(launcher, command)).toEqual({
      ok: false,
      code: TAUBE_ERROR.commandFailed,
      exitCode: 1,
      stderr: message,
      deliveryUnknown: true,
    });
  });

  it('§2.4: a refusal before the prompt was sent is not uncertain', async () => {
    const failed = { sessionId: null, promptDelivered: false, status: 'failed' };
    const launcher = launcherOf(
      { type: 'output', stream: 'stdout', data: JSON.stringify(failed) },
      { type: 'exit', exitCode: 1 },
    );

    expect(await runCommand(launcher, command)).not.toHaveProperty('deliveryUnknown');
  });

  it('§10.2: a refusal that prints only to stderr has no failure code', async () => {
    const message = 'taube: A queued follow-up cannot claim --request-id.\n';
    const launcher = launcherOf(
      { type: 'output', stream: 'stderr', data: message },
      { type: 'exit', exitCode: 1 },
    );

    expect(await runCommand(launcher, command)).toEqual({
      ok: false,
      code: TAUBE_ERROR.commandFailed,
      exitCode: 1,
      stderr: message,
    });
  });
});
