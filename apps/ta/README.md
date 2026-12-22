# ta

## Memory tools

Every agent can query its own records and shared facts during an eligible turn. The server
uses the container identity. The same check applies to Taube. A session started without
memory has no tool access.

Use one JSON object on stdin. The command help lists the accepted fields. Examples with
synthetic data follow.

```sh
printf '%s\n' '{"query":"train","type":"memory"}' | ta memory search
printf '%s\n' '{"id":12}' | ta memory get
printf '%s\n' '{"id":12}' | ta memory history
printf '%s\n' '{"scope":"agent","key":"Travel","text":"Prefer trains","sourceId":42}' | ta memory propose
```

Search returns IDs, revisions and a pagination offset. Negative IDs identify summaries.
Proposals require a source message from the same agent. Include both `id` and `version`
to suggest a correction or archive. Obvious credential patterns are rejected. Only owner approval changes the active record.

For new sessions with tools enabled, Taube receives the stdio command
`/usr/local/bin/ta memory mcp`. Its four tools are `memory_search`, `memory_get`,
`memory_history` and `memory_propose`. The MCP server uses newline-delimited JSON-RPC
and reads credentials from the same file as the CLI. Taube persists the registration
for follow-ups. For sessions created before MCP registration or adapters that do not
expose the tools, use the commands above. A rejected registration does not automatically
resend a prompt.
