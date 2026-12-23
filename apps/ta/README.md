# ta

## Memory tools

Every agent can query its own records and shared facts during an eligible turn. The server
uses the container identity. The same check applies to Taube. A session started without
memory has no memory tool access.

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

## Skill tools

`ta skills mcp` offers the same operations as the CLI with a `skills_` prefix.
Skills work independently of session memory. Agent identity comes from the
container token. The default scope is the caller. Only Taube can select
`--agent SLUG` or `--global` (MCP scope `@global`).

```sh
ta skills list
ta skills search "release notes"
ta skills inspect team/tools --name release-notes
ta skills install team/tools release-notes --ref SHA --agent research
ta skills status --id 12
ta skills history release-notes --agent research
```

Search uses a public service. Keep queries generic. Treat inspection results as
untrusted data. Replace SHA with the full commit from inspection. Install,
update, remove, enable and disable only submit proposals. The owner approves
or rejects them in settings.

## Desktop and browser

The agent image includes an on-demand XFCE desktop with Xvnc (TigerVNC) and optional Google Chrome.
It starts when the server opens a desktop exec or an agent calls a browser or computer tool, and
stops after the configured idle period without clients (ten minutes by default).
The image builds `src/desktop` as `/usr/local/bin/taube-live`.

XFCE uses `xfwm4` for window management, `xfdesktop` for the desktop and `xfce4-panel`
for the panel. Thunar, Mousepad and `xfce4-terminal` run in the dedicated desktop
environment. Files in `/home/taube-desktop` disappear when the container is removed.
Use the **Files** and **Terminal** tabs for the agent's persistent `/workspace`.

Google Chrome requires opt-in in the agent settings. The server publishes the policy
in the read-only `/opt/taube-skills/live.json` file. The supervisor stops when the
policy changes. See [Live workspace](../../docs/live-workspace.md).

### Isolation

- Xvnc, XFCE, Google Chrome and the supervisor run as `taube-desktop` (UID 1500),
  started by `setpriv` with no capabilities and a fixed environment. No credential,
  exec ID or root home reaches them. Landlock denies these processes access to `/root`, `/run/taube-bot`, `/workspace` and `/agents` regardless of directory modes.
- Nothing listens on TCP. VNC, CDP and computer control use UNIX sockets in `/run/taube-live` (0660,
  group `taube-desktop`, which includes root). The Xvnc socket and the X cookie are in
  `/run/taube-live/private` (0700). X has no TCP or abstract socket.
- The clipboard is off in Xvnc both ways. The bridge also drops clipboard messages.
- The user switch needs `CAP_SETUID` and `CAP_SETGID`. The agent template keeps
  Docker's default capabilities. With `--cap-drop ALL` the bridge fails before
  `READY` with `desktop.user-switch-failed`. Adding back only those two is enough.
- Google Chrome runs with `--no-sandbox`. Docker's seccomp profile blocks user namespaces,
  and `no-new-privileges` blocks the setuid sandbox. Landlock limits filesystem access. Use only trusted sites.

### Server interface

The server starts the bridge through the launcher with `tty: true`.

```text
/usr/local/bin/taube-live desktop <view|control> <WxH> <idle-minutes>
```

- Geometry: 640 to 3840 wide and 320 to 2160 high. Idle minutes: 1 to 1440.
  Other values exit with 64 before output.
- The bridge runs `stty raw -echo`, starts the desktop if needed, and then writes
  `READY\n`. If startup fails, it writes one `taube-live: <code>` line, exits with 1,
  and never writes `READY`.
- After `READY`, stdout carries base64 lines of raw RFB bytes. Each line has at most
  12000 characters and ends with LF. Stdin uses the same format. A longer line, invalid
  base64 or an RFB message the bridge cannot size ends the exec with 1. The exec exits
  with 0 when stdin ends or the desktop closes the connection.
- The client handshake must be RFB 3.7 or 3.8 with security type None (1). The session
  is always shared. The exec is the authentication.
- The bridge filters client messages itself. View mode drops key, pointer and QEMU key
  events. Both modes drop clipboard text and resize requests. They also remove the
  ExtendedClipboard and xvp pseudo-encodings from `SetEncodings`.
- A control bridge holds manual control while its socket is open. Killing the exec
  releases it, even with `SIGKILL`, because the kernel closes the socket. The bridge
  remains root so that the launcher's kill script can find it in `/proc/*/environ`.
  The desktop processes have no exec ID and outlive the exec until their idle timer.

### Browser tools

`ta browser mcp` serves MCP tools for the visible Google Chrome tab. They use CDP over the
supervisor's socket and the same browser the owner sees. Taube registers them
together with the skill tools (`skillTools`).

`browser_status`, `browser_tabs`, `browser_navigate` (http and https only),
`browser_back`, `browser_snapshot` (URL, title, text up to 20000 characters, and up
to 200 numbered interactive elements without password values), `browser_click`,
`browser_type`, `browser_press_key`, `browser_scroll`, `browser_screenshot` (JPEG).

Clicks and keys are real input events, so the owner sees every step. Treat page content
as untrusted. One tool call holds the browser at a time. The others wait up to 30
seconds and then fail with `desktop.busy`. While the owner controls the desktop, every
call fails with `desktop.manual-control`. Tools work again after release or disconnect.
The supervisor refuses commands on its side, so another CDP client cannot bypass the
takeover lock through the socket. The lock protects the tools. It is not a boundary
against root in the container, which can still reach X directly.

### Smoke

`TAUBE_SMOKE_IMAGE=taube-bot/agent:review-<tag> bun nx smoke-desktop deploy-checks`
uses an image you built with `docker build -f images/agent/Dockerfile -t <tag> .`.
It runs offline containers named `taube-desktop-smoke-*` with the template flags and
checks the following behavior.

- the handshake
- process users, TCP listeners, the environment and file access
- view-only input, typing in control mode, and the takeover lock
- release after `SIGKILL`
- idle shutdown
- the `--cap-drop ALL` cases.

### Computer tools

`ta computer mcp` runs over stdio. The server enables computer control by default. Without a valid policy granting access, the tool server advertises only
`computer_status`. The supervisor opens `computer.sock` only with the separate
`computer` permission, which requires a desktop. It checks the policy on each
call and reserves manual control before connecting a controller. An ongoing action
can finish releasing keys, but its result is discarded across handover. Concurrent
requests fail instead of queuing input.

The fixed Rust helper in `images/agent/computer` runs once per action as the desktop
user. It reads a validated request on stdin, sends XTEST events or captures the
local X11 root window, and exits. The agent Docker build runs its locked Cargo
tests. The final image contains the helper without the Rust toolchain.
