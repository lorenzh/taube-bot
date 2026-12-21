import { describe, expect, it } from 'bun:test';
import { ContainerName } from './container-name';
import { execContainer, ExecId, execIdFor } from './exec-id';

const UUID = '00000000-0000-4000-8000-000000000001';

describe('ExecId', () => {
  it('§8.1: names the container its exec runs in, so kill needs no launcher state', () => {
    const name = ContainerName.parse('login-claude');

    expect(execContainer(execIdFor(name, UUID))).toBe(name);
  });

  it('§8.1: an exec ID cannot point kill at another container', () => {
    expect(ExecId.safeParse(`nginx.${UUID}`).success).toBe(false);
  });
});
