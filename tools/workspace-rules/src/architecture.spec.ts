import { describe, expect, it } from 'bun:test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  missingFolders,
  missingProjects,
  readDomainDependencies,
  readRepositoryMap,
} from './architecture-doc';
import { expectedAlias, tagProblem } from './tag-check';
import { DOMAIN_DEPENDENCIES } from './tag-scheme.mjs';
import { readArchitectureDoc, readPathAliases, readProjects, WORKSPACE_ROOT } from './workspace';

const projects = readProjects();
const doc = readArchitectureDoc();
const libraries = projects.filter(({ root }) => root.startsWith('libs/'));

describe('§10.4: every Nx project is in the architecture map', () => {
  it('names each project with its path, status exists and its tags', () => {
    const rows = readRepositoryMap(doc);
    const mismatches = projects.filter(
      ({ root, tags }) =>
        !rows.some(
          (row) =>
            row.path === root &&
            row.status === 'exists' &&
            [...row.tags].sort().join() === [...tags].sort().join(),
        ),
    );

    expect(mismatches).toEqual([]);
  });

  it('lists no path with status exists that is not an Nx project', () => {
    const roots = projects.map(({ root }) => root);

    expect(missingProjects(readRepositoryMap(doc), roots)).toEqual([]);
  });

  it('reports a map row with status exists that is not an Nx project', () => {
    const rows = [
      { path: 'libs/chat/contracts', status: 'exists', tags: [] },
      { path: 'libs/chat/util', status: 'planned', tags: [] },
      { path: 'libs/chat/web-ui', status: 'exists', tags: [] },
    ];

    expect(missingProjects(rows, ['libs/chat/contracts'])).toEqual(['libs/chat/web-ui']);
  });

  it('lists only folders with status folder that exist in the repository', () => {
    const exists = (path: string) => existsSync(join(WORKSPACE_ROOT, path));

    expect(missingFolders(readRepositoryMap(doc), exists)).toEqual([]);
  });

  it('reports a map row with status folder whose path does not exist', () => {
    const rows = [
      { path: 'migrations/', status: 'folder', tags: [] },
      { path: 'images/agent', status: 'folder', tags: [] },
      { path: 'images/server', status: 'planned', tags: [] },
    ];

    expect(missingFolders(rows, (path) => path === 'migrations/')).toEqual(['images/agent']);
  });

  it('lists the same domain dependencies as the ESLint rules', () => {
    expect(readDomainDependencies(doc)).toEqual(DOMAIN_DEPENDENCIES);
  });
});

describe('§10.4: every Nx project follows the tag scheme', () => {
  it('gives each project one scope, type and platform tag that fit its folder', () => {
    const problems = projects.flatMap((project) => {
      const problem = tagProblem(project);
      return problem === undefined ? [] : [`${project.root}: ${problem}`];
    });

    expect(problems).toEqual([]);
  });

  it('gives each library the path alias @taube-bot/<path below libs>', () => {
    const aliases = readPathAliases();
    const missing = libraries
      .filter(({ root }) => aliases[expectedAlias(root)] !== `./${root}/src/index.ts`)
      .map(({ root }) => root);

    expect(missing).toEqual([]);
  });

  it('reports a library whose type tag does not match its folder', () => {
    const project = {
      root: 'libs/chat/web-ui',
      tags: ['scope:chat', 'type:web-feature', 'platform:web'],
    };

    expect(tagProblem(project)).toBe('type:web-feature does not match folder web-ui');
  });

  it('reports a library without a platform tag', () => {
    const project = { root: 'libs/chat/contracts', tags: ['scope:chat', 'type:contracts'] };

    expect(tagProblem(project)).toBe('needs exactly one scope:, one type: and one platform: tag');
  });
});
