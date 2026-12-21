import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { WORKSPACE_ROOT } from './deploy-files';

const main = 'a'.repeat(40);
const head = 'b'.repeat(40);
const squash = 'c'.repeat(40);
const tree = 'd'.repeat(40);
const repo = { full_name: 'example/project' };
const branch = 'task/example';
const merged = '2026-04-04T11:00:00Z';
const finished = '2026-04-04T10:59:00Z';
const workflow = { id: 8, path: '.github/workflows/ci.yml' };
const pr = {
  number: 7,
  state: 'closed',
  base: { ref: 'main', sha: main, repo },
  head: { ref: branch, sha: head, repo },
  merged_at: merged,
  merge_commit_sha: squash,
};
const run = {
  id: 42,
  event: 'pull_request',
  path: workflow.path,
  workflow_id: workflow.id,
  status: 'completed',
  conclusion: 'success',
  head_sha: head,
  head_branch: branch,
  head_repository: repo,
  repository: repo,
  updated_at: finished,
  pull_requests: [],
};
const steps = [
  'Run bun install --frozen-lockfile',
  'Run bunx --bun playwright install --with-deps chromium',
  'Run bun nx format:check',
  'Schema and migrations match',
  'Run bun nx run-many -t lint typecheck test build',
  'Run bun nx run-many -t integration',
  'Run bun nx e2e web-e2e',
].map((name) => ({ name, status: 'completed', conclusion: 'success' }));
const job = {
  name: 'main',
  run_id: 42,
  head_sha: head,
  status: 'completed',
  conclusion: 'success',
  completed_at: finished,
  steps: [
    ...steps,
    { name: 'Verified PR #7 at base ' + main, status: 'completed', conclusion: 'success' },
  ],
};
const fixture = {
  pulls: [pr],
  commit: { sha: head, tree: { sha: tree } },
  compare: { status: 'ahead', base_commit: { sha: main }, merge_base_commit: { sha: main } },
  workflow,
  runs: { total_count: 1, workflow_runs: [run] },
  jobs: { total_count: 1, jobs: [job] },
};

// Shell functions replace both commands. Any unexpected endpoint fails locally.
const stub = `
git() {
  case "$*" in
    "rev-list --parents -n 1 $GITHUB_SHA") echo "$PARENTS";;
    "rev-parse HEAD") echo "$CHECKOUT";;
    "rev-parse $GITHUB_SHA^{tree}") echo "$TREE";;
    *) return 1;;
  esac
}
gh() {
  case "$*" in
    "api repos/example/project/commits/$GITHUB_SHA/pulls") key=pulls;;
    "api repos/example/project/git/commits/$HEAD_SHA") key=commit;;
    "api repos/example/project/compare/$BEFORE...$HEAD_SHA?per_page=1") key=compare;;
    "api repos/example/project/actions/workflows/ci.yml") key=workflow;;
    "api repos/example/project/actions/workflows/ci.yml/runs?head_sha=$HEAD_SHA&event=pull_request&per_page=2") key=runs;;
    "api repos/example/project/actions/runs/42/jobs") key=jobs;;
    *) return 1;;
  esac
  jq -ec --arg key "$key" '.[$key]' <<<"$DATA"
}
source .github/verified-squash.sh
`;
function verified(changes: Record<string, unknown> = {}, env: Record<string, string> = {}) {
  const result = Bun.spawnSync(['bash', '-c', stub], {
    cwd: WORKSPACE_ROOT,
    env: {
      PATH: process.env['PATH'],
      GITHUB_REPOSITORY: repo.full_name,
      GITHUB_EVENT_NAME: 'push',
      GITHUB_REF: 'refs/heads/main',
      GITHUB_SHA: squash,
      CHECKOUT: squash,
      BEFORE: main,
      HEAD_SHA: head,
      PARENTS: squash + ' ' + main,
      TREE: tree,
      DATA: JSON.stringify({ ...fixture, ...changes }),
      ...env,
    },
  });
  return result.exitCode === 0;
}
describe('CI proof on main', () => {
  it('accepts a verified squash even after branch deletion', () => expect(verified()).toBe(true));
  it('requires a single push commit on main with the previous tip as its only parent', () => {
    for (const env of [
      { GITHUB_EVENT_NAME: 'pull_request' },
      { GITHUB_REF: 'refs/heads/dev' },
      { PARENTS: squash + ' ' + head },
      { PARENTS: [squash, main, head].join(' ') },
      { TREE: main },
      { CHECKOUT: main },
    ])
      expect(verified({}, env)).toBe(false);
  });
  it('requires a unique merged PR and exact base, head ancestry and tree', () => {
    for (const pulls of [
      [],
      [pr, pr],
      [{ ...pr, number: 8 }],
      [{ ...pr, merged_at: null }],
      [{ ...pr, merge_commit_sha: main }],
      [{ ...pr, base: { ...pr.base, sha: head } }],
      [{ ...pr, head: { ...pr.head, repo: null } }],
    ])
      expect(verified({ pulls })).toBe(false);
    expect(verified({ compare: { ...fixture.compare, merge_base_commit: { sha: tree } } })).toBe(
      false,
    );
    expect(verified({ commit: { sha: head, tree: { sha: main } } })).toBe(false);
  });
  it('fails closed on missing API data, unrelated or ambiguous runs', () => {
    for (const changes of [
      { workflow: null },
      { jobs: null },
      { runs: { ...fixture.runs, total_count: 2 } },
      { compare: null },
    ])
      expect(verified(changes)).toBe(false);
    for (const delta of [
      { workflow_id: 5 },
      { path: 'other.yml' },
      { event: 'push' },
      { head_sha: main },
      { head_branch: 'elsewhere' },
      { status: 'in_progress' },
      { conclusion: 'failure' },
      { updated_at: '2026-04-05T00:00:00Z' },
    ]) {
      expect(verified({ runs: { total_count: 1, workflow_runs: [{ ...run, ...delta }] } })).toBe(
        false,
      );
    }
  }, 20_000);
  it('rejects runs without an exact PR and base marker', () => {
    for (const partial of [
      steps,
      [
        ...steps,
        { name: 'Verified PR #7 at base ' + tree, status: 'completed', conclusion: 'success' },
      ],
    ]) {
      expect(verified({ jobs: { total_count: 1, jobs: [{ ...job, steps: partial }] } })).toBe(
        false,
      );
    }
  });
  it('requires all steps including integration and E2E to have passed', () => {
    for (const partial of [
      job.steps.filter((step) => step.name !== 'Run bun nx e2e web-e2e'),
      steps.map((step) => ({ ...step, conclusion: 'skipped' })),
    ]) {
      expect(verified({ jobs: { total_count: 1, jobs: [{ ...job, steps: partial }] } })).toBe(
        false,
      );
    }
  });
  it('checks out without credentials and grants only read access', () => {
    const file = readFileSync(WORKSPACE_ROOT + '/' + workflow.path, 'utf8');
    const config = Bun.YAML.parse(file) as {
      permissions: Record<string, string>;
      jobs: {
        main: {
          steps: {
            id?: string;
            uses?: string;
            with?: Record<string, unknown>;
            env?: Record<string, string>;
          }[];
        };
      };
    };
    expect(config.permissions).toEqual({
      contents: 'read',
      actions: 'read',
      'pull-requests': 'read',
    });
    const pipeline = config.jobs.main.steps;
    expect(pipeline[0]?.with?.['persist-credentials']).toBe(false);
    expect(pipeline.filter((step) => step.env?.['GH_TOKEN']).map((step) => step.id)).toEqual([
      'proof',
    ]);
  });
  it('runs full CI unconditionally on PRs and by default on pushes', () => {
    const file = readFileSync(WORKSPACE_ROOT + '/' + workflow.path, 'utf8');
    const config = Bun.YAML.parse(file) as {
      jobs: { main: { steps: { id?: string; name?: string; run?: string; if?: string }[] } };
    };
    const pipeline = config.jobs.main.steps;
    expect(pipeline.find((step) => step.id === 'proof')?.if).toBe(
      "github.event_name == 'push' && github.ref == 'refs/heads/main'",
    );
    const marker = pipeline.at(-1);
    expect(marker?.name).toBe(
      'Verified PR #${{ github.event.pull_request.number }} at base ${{ github.event.pull_request.base.sha }}',
    );
    expect(marker?.if).toBe("github.event_name == 'pull_request'");
    for (const action of steps) {
      const step = pipeline.find((item) => (item.name ?? 'Run ' + item.run) === action.name);
      expect(step?.if).toBe("steps.proof.outputs.verified != 'true'");
    }
  });
});
