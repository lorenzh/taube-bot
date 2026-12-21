import { describe, expect, it } from 'bun:test';
import { QUEUE_KINDS, STARTS_CONTAINER } from './queue.constants';

describe('STARTS_CONTAINER', () => {
  it('§2.1: only message and routine entries start a stopped container', () => {
    expect(QUEUE_KINDS.filter((kind) => STARTS_CONTAINER[kind])).toEqual(['message', 'routine']);
  });
});
