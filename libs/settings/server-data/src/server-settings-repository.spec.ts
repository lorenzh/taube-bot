import { beforeEach, describe, expect, it } from 'bun:test';
import { createServerSettingsRepository, type ServerSettingsRepository } from './index';
import { openMigratedTestDatabase } from './testing';

const VALUES = { idleMinutes: 30, maxRunning: 2, memoryPerContainerMib: 3072 };
let repository: ServerSettingsRepository;

beforeEach(() => {
  repository = createServerSettingsRepository(openMigratedTestDatabase());
});

describe('server settings repository', () => {
  it('has no row before the first save', () => {
    expect(repository.read()).toBeUndefined();
  });

  it('keeps one row and counts the revision up on every save', () => {
    expect(repository.save(VALUES, '2026-12-21T09:00:00.000Z').revision).toBe(1);
    const second = repository.save({ ...VALUES, idleMinutes: 45 }, '2026-12-21T09:05:00.000Z');

    expect(second).toEqual({
      id: 1,
      ...VALUES,
      idleMinutes: 45,
      revision: 2,
      updatedAt: '2026-12-21T09:05:00.000Z',
    });
    expect(repository.read()).toEqual(second);
  });

  it.each([
    { ...VALUES, idleMinutes: 4 },
    { ...VALUES, idleMinutes: 121 },
    { ...VALUES, maxRunning: 0 },
    { ...VALUES, memoryPerContainerMib: 1024 },
    { ...VALUES, memoryPerContainerMib: 3000 },
  ])('E72, E76: the database itself refuses %p', (values) => {
    expect(() => repository.save(values, '2026-12-21T09:00:00.000Z')).toThrow();
    expect(repository.read()).toBeUndefined();
  });
});
