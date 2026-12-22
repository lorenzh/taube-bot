# Session context and memory

A chat is the ordered history of one agent. A section marks where a session first appeared or resumed after other activity. Use the history panel to jump, rename, delete, or explicitly continue. Opening a notification, scrolling, or previewing a session never selects it for a follow-up.

## What the agent receives

- On the first normal message, the server selects pinned notes, recent session summaries and matching active facts. The default budget is 1,200 estimated tokens using three UTF-8 bytes per token, with ceilings of 400 each for pins and summaries. Whole blocks that do not fit are skipped. The inspector explains omissions.
- The latest distinct completed sessions contribute a full handover, a short statement, then a topic. Any additional configured slots also contribute topics. After the window, the agent can still search the archive. Failed starts, private sessions and routines do not advance this window. Failed or missing summaries leave gaps. An unfinished summary can delay dispatch by up to two seconds, then the latest completed exchange can supply a labeled excerpt.
- Native continuation does not repeat those blocks. Recovery reconstructs only the selected session. The memory tool hint identifies the current source message. The model must treat retrieved content as data. It grants no permissions.
- Starting without memory opts the session out of automatic recall, summarization and server-side tool access, including on resume. Existing instructions, files, ordinary chat history, diagnostic retention and other container capabilities still apply. The authenticated container is the security boundary. Its processes share the current agent's access during a permitted turn.

## Settings and generation

Server settings control generation, model choice, automatic window (0–10), budget and snapshot lifetime (0–90 days). Each agent has separate switches for generation, injection and tools. Existing sessions are not automatically backfilled. Use the inspector to request a summary of a selected older session.

The built-in extractive setting quotes bounded excerpts from the latest two completed exchanges. It uses no model. Optional local generation requires mounting a private Unix socket at `/run/taube-ollama/api.sock` in the server only. Provide a trusted local relay for GET `/api/tags` and POST `/api/chat` to an Ollama installation with local models. Restrict its parent directory to the operator, allow server UID 10001 to traverse the mounted directory and connect to the socket, and deny all other routes. There is no configurable network URL in the app. Verify with the synthetic settings test before enabling a model. Do not mount the socket in agent containers.

The worker processes one queued session at a time. Jobs survive restarts. A new completed turn replaces the job for that session. An edit, deletion, disabling summaries or changing model settings invalidates older work. A failure is visible for manual retry. Changing providers does not automatically resubmit old jobs. The API never falls back to another provider. The model receives up to 32 recent completed message texts of at most 3,000 characters each, split into smaller batches when needed. It has no tools. Output must match the summary schema and cite valid source IDs. Effort sets a generation limit including reasoning. Supported models additionally receive a reasoning switch or level. One provider call has a 60-second timeout.

## Control and limits

Manage global facts in settings and scoped facts under each agent. Matching keys use the agent value first. Only the owner can approve a proposal, restore a revision, archive or erase a fact. The summary filter detects verbatim superseded values after normalization. It cannot establish that a paraphrase or a model inference is still correct. Review important changes. Searches use SQLite FTS5. For tool usage see [the agent CLI](../apps/ta/README.md).

The inspector separates configured instruction files from injected blocks. It shows the recorded attempt, delivery status and later tool hits. A preview uses current settings. It cannot reconstruct private provider instructions, reasoning or which files an agent read. Expired or deleted evidence cannot be recreated from a preview. Set retention to zero to disable snapshots. Ordinary chat history and summary revisions remain independent.

Treat the database, backups, prompts and free text as private. Basic credential patterns are filtered during generation and memory creation, but arbitrary secrets cannot be identified reliably. Keep secrets in the vault. Deletion removes dependent snapshots, but cannot undo delivery, remove other messages quoting the same information or change existing backups.
