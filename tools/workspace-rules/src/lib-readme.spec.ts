import { describe, expect, it } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readmeProblem, REQUIRED_HEADINGS } from './lib-readme';
import { WORKSPACE_ROOT } from './workspace';

const readme = (...headings: string[]): string =>
  ['# Library', ...headings.flatMap((heading) => [`## ${heading}`, 'Text.'])].join('\n\n');

/** Library roots: every `libs/<group>/<name>` folder with a `project.json`. */
function libraryRoots(): string[] {
  const libs = join(WORKSPACE_ROOT, 'libs');
  return readdirSync(libs).flatMap((group) =>
    readdirSync(join(libs, group))
      .map((name) => join('libs', group, name))
      .filter((root) => existsSync(join(WORKSPACE_ROOT, root, 'project.json'))),
  );
}

describe('lib README: every library documents itself', () => {
  it('accepts a README with the headings Purpose, Public API and Tests', () => {
    expect(readmeProblem(readme(...REQUIRED_HEADINGS))).toBeUndefined();
  });

  it('accepts further headings and ignores the case of a required one', () => {
    expect(readmeProblem(readme('Purpose', 'Public api', 'Extra', 'Tests'))).toBeUndefined();
  });

  it('reports a missing README', () => {
    expect(readmeProblem(undefined)).toBe('has no README.md');
  });

  it('names each missing heading', () => {
    expect(readmeProblem(readme('Purpose'))).toBe('lacks the headings: Public API, Tests');
  });

  it('does not count a heading inside a code block', () => {
    const text = `${readme('Purpose', 'Public API')}\n\n\`\`\`md\n## Tests\n\`\`\`\n`;

    expect(readmeProblem(text)).toBe('lacks the headings: Tests');
  });

  it('does not count a deeper heading level', () => {
    expect(readmeProblem(`${readme('Purpose', 'Public API')}\n### Tests\n`)).toBe(
      'lacks the headings: Tests',
    );
  });

  it('finds every library of libs/', () => {
    expect(libraryRoots().length).toBeGreaterThan(0);
  });

  it('every library under libs/ has a README with the required headings', () => {
    const problems = libraryRoots()
      .map((root) => {
        const path = join(WORKSPACE_ROOT, root, 'README.md');
        const problem = readmeProblem(existsSync(path) ? readFileSync(path, 'utf8') : undefined);
        return problem && `${root} ${problem}`;
      })
      .filter(Boolean);

    expect(problems).toEqual([]);
  });
});
