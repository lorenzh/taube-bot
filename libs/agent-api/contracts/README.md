# @taube-bot/agent-api/contracts

## Purpose

Routes, limits, error codes and schemas of the agent API (spec §4, §8.2), which `ta` and the server share: what an agent may send and what it gets back.

## Public API

`LiveOutput` and `LiveAck` validate temporary verification events on `AGENT_API_PATH.live`. Each batch contains only complete summary lines matching `isLiveLine` and is limited to `LIVE_TEXT_MAX` characters.

`ProposalReceipt` carries the waiting proposal number and confirmation message.

- `AGENT_API_BASE_PATH`, `AGENT_API_PATH`, `AGENT_TOKEN_SCHEME`: where the routes sit and how the token travels (`Authorization: Bearer`).
- `AGENT_API_LIMITS`: caps of the API: token length (128), `ta notify` per agent and hour (30), text and body sizes, `ta chat history` pages.
- `AGENT_API_CLIENT`: what `ta` reads in its container: `TAUBE_BOT_API`, the token file, timeout and answer cap.
- `AGENT_API_ERROR`, `AgentApiErrorCode`, `AgentApiResponseCode`: the error catalog, including the codes `ta` itself reports (`no-token`, `unreachable`, `bad-response`, `usage`).
- `ERROR_MESSAGES`, `errorBodyOf(code)`, `AgentApiErrorBody`: the `{"error", "code"}` shape of every failure (spec §4.1).
- `NotifyInput`, `ChatHistoryQuery`: requests. `NotifyResult`, `VaultListResult`, `AgentListResult`, `AgentSummary`, `ChatHistoryResult`, `ChatHistoryMessage`: answers. Vault requests and entries come from `@taube-bot/vault/contracts`, also `VaultRunInput` and `VaultRunFrame`. `AGENT_API_STREAM_CONTENT_TYPE` is the NDJSON type of the `vault run` answer.

`AGENT_API_PATH.memory` accepts the shared `MemoryTool` contract and returns a `MemoryResult` page.

## Tests

`bun nx test agent-api-contracts`: the schema boundaries and the error body.

`SubagentStatus`, `SubagentOffset` and `SubagentList` validate the status filter and response of `ta subagents`.

`AGENT_API_PATH.skills` accepts a `SkillsTool` and returns a `SkillsResult`. Mutations are proposals.
