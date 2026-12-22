# Skill management

Open **Settings → Server → Global skills** for defaults. In an agent's settings, **Skills** shows that agent's effective list. The built-in `find-skills` belongs to the image and is read-only. Its instructions direct agents to the internal MCP tools or `ta skills`.

## Add and review a skill

1. Search with public keywords or paste a public GitHub repository such as `example/tools`. The form also accepts `npx skills add example/tools --skill travel`. The server parses this input as data and rejects additional flags and shell syntax.
2. Select the skills to install. Check the source, commit and files. Pay particular attention to commands, external destinations and requests for credentials. The [installer](host-setup.md) runs separately and uses a pinned CLI. It cannot determine whether instructions are trustworthy.
3. Install the selected skills. Each installation is independent. A later failure leaves earlier successes in place.
4. To write a local skill, enter a name and a complete `SKILL.md` with matching YAML metadata. Use lowercase letters, digits and single hyphens in names.

```markdown
---
name: travel
description: Compare train journeys
---

Prefer direct routes. Include the number of transfers in each result.
```

Check for updates explicitly. Review the new commit before applying it. Version history shows up to 100 saved revisions per name and scope. Restoring an older revision creates another revision. Removing a local override reveals the current global default. A per-agent switch can change activation while the content continues to follow global updates.

## Requests from chat

Ask Taube to find a skill and specify who should use it. Other agents can request changes for themselves. Taube can also target another agent or all agents. Each change requires an explicit owner decision in the chat or settings. Search and inspection leave installed files unchanged. Only the authenticated app API can approve a request.

Review the target, source, full commit and files before approving. The server checks the target again after downloading and rejects stale requests. Reject an outdated request and ask for a new one. The requesting agent can query the decision by ID. Closing the chat preserves pending requests.

## Runtime

SQLite stores revisions and decisions. The server rebuilds each agent's read-only directory on startup and switches its `current` link after staging all active files. Backends can cache skill discovery. Start a new session if a running session has already loaded its skill list. Removing a skill cannot undo instructions a session has already read.

Search sends keywords to skills.sh. Never include private information. Skills run with the agent's existing access when the agent follows their instructions. Keep secrets in the vault. Local workspace files can affect backend discovery independently of the managed directory.
