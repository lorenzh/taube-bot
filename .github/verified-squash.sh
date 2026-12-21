#!/usr/bin/env bash
# Exit zero only on positive evidence. Never evaluate data returned by GitHub.
set -euo pipefail

[[ $GITHUB_EVENT_NAME == push && $GITHUB_REF == refs/heads/main ]]
[[ $GITHUB_SHA =~ ^[0-9a-f]{40}$ && $BEFORE =~ ^[0-9a-f]{40}$ ]]
[[ $(git rev-parse HEAD) == "$GITHUB_SHA" ]]
[[ $(git rev-list --parents -n 1 "$GITHUB_SHA") == "$GITHUB_SHA $BEFORE" ]]
tree=$(git rev-parse "$GITHUB_SHA^{tree}")
[[ $tree =~ ^[0-9a-f]{40}$ ]]

api() {
  gh api "repos/$GITHUB_REPOSITORY/$1"
}

# The run's pull_requests array can be empty after the head branch is deleted.
pr=$(api "commits/$GITHUB_SHA/pulls" |
  jq -ec --arg repo "$GITHUB_REPOSITORY" --arg base "$BEFORE" --arg sha "$GITHUB_SHA" '
    select(length == 1) | .[0] |
    select((.number | type) == "number" and .state == "closed" and .merged_at != null and .merge_commit_sha == $sha
      and .base.repo.full_name == $repo and .base.ref == "main" and .base.sha == $base
      and .head.repo.full_name == $repo and .head.sha != $sha and (.head.ref | length > 0))')
head=$(jq -er '.head.sha' <<<"$pr")
[[ $head =~ ^[0-9a-f]{40}$ ]]
api "git/commits/$head" |
  jq -e --arg head "$head" --arg tree "$tree" '.sha == $head and .tree.sha == $tree' >/dev/null
api "compare/$BEFORE...$head?per_page=1" |
  jq -e --arg base "$BEFORE" '
    .status == "ahead" and .base_commit.sha == $base and .merge_base_commit.sha == $base' >/dev/null

# Name alone is ambiguous. Bind the run to the workflow ID, event, repository and PR tip.
workflow=$(api actions/workflows/ci.yml |
  jq -er 'select(.path == ".github/workflows/ci.yml") | .id | numbers')
run=$(api "actions/workflows/ci.yml/runs?head_sha=$head&event=pull_request&per_page=2" |
  jq -er --argjson pr "$pr" --argjson workflow "$workflow" '
    select(.total_count == 1 and (.workflow_runs | length) == 1) | .workflow_runs[0] |
    select(.workflow_id == $workflow and .path == ".github/workflows/ci.yml"
      and .repository.full_name == $pr.base.repo.full_name
      and .head_repository.full_name == $pr.head.repo.full_name
      and .event == "pull_request" and .head_sha == $pr.head.sha and .head_branch == $pr.head.ref
      and .status == "completed" and .conclusion == "success"
      and (.updated_at | fromdateiso8601) <= ($pr.merged_at | fromdateiso8601)) | .id | numbers')
[[ $run =~ ^[0-9]+$ ]]

# A successful job with skipped checks does not prove a full run.
api "actions/runs/$run/jobs" |
  jq -e --argjson id "$run" --arg head "$head" --argjson pr "$pr" '
    select(.total_count == 1 and (.jobs | length) == 1) | .jobs[0] |
    select(.name == "main" and .run_id == $id and .head_sha == $head
      and .status == "completed" and .conclusion == "success"
      and (.completed_at | fromdateiso8601) <= ($pr.merged_at | fromdateiso8601)) |
    [
      "Run bun install --frozen-lockfile",
      "Run bunx --bun playwright install --with-deps chromium",
      "Run bun nx format:check",
      "Schema and migrations match",
      "Run bun nx run-many -t lint typecheck test build",
      "Run bun nx run-many -t integration",
      "Run bun nx e2e web-e2e",
      "Verified PR #\($pr.number) at base \($pr.base.sha)"
    ] - [.steps[] | select(.status == "completed" and .conclusion == "success") | .name] == []' >/dev/null
echo "Verified full pull request run $run for $head and unchanged tree $tree."
