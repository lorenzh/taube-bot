# Live workspace

In an agent chat, select the monitor icon (**Open workspace**). Verify your passkey and choose **Start container** if prompted. Starting the container uses a normal runtime slot and sends no chat message. On a large screen, drag the divider or expand the workspace. On a phone, close the full-screen panel to return to chat.

Verification lasts ten minutes in the current signed-in session. Verify again when prompted. Revoking the session or restarting the server ends access. Avoid entering secrets in the workspace or leaving it open on an unattended device.

## Stop a container

In the open workspace, choose **Stop container** and confirm. Save your work first. Stopping closes the agent's terminals and desktop. Temporary desktop files can be lost. The agent, chat history and persistent workspace files remain available.

If the launcher cannot confirm the stop, the container may still be running. The server retries the stop before the next start.

The stop is temporary. The next job starts the container automatically. To start it yourself, choose **Start container** in the workspace.

If the agent is busy, wait for the job to finish before trying again. A confirmation applies only to the container you selected. If it has been replaced, cancel the dialog and check the new container before confirming again. Verify your passkey again if prompted.

## Activity

**Activity** shows the streaming answer and up to 30 recent tool calls. The chat card keeps the last observed summary in memory and collapses after the turn. Brief calls can finish between refreshes. Taube supplies tool titles, status and times. The live view shows recognized command names and operations or a tool category. The CLI tool events omit stdout and stderr.

For a trusted check, keep **Activity** visible with **Terminal** enabled and ask the agent to run, for example, `ta live run -- bun run test`. The other allowed checks are `bun run check`, `bun run build`, `git status` and `pwd`. Use only projects whose scripts you trust. The commands run with the agent's permissions.

The wrapper sends a check label, recognized summary lines and the exit code. It omits arbitrary output, file names and arguments. Some checks show only the label and exit code. A check needs an active agent turn and a viewer to start. Switching tabs or hiding the page stops refreshing the viewer. After ten seconds without a refresh the server clears the buffer and rejects further output. A rejected batch stops the check. The wrapper allows five minutes and 64 batches of up to 4,096 characters. The server keeps the latest 32,768 characters of one check per agent in memory. Normal chat history still applies to anything the agent puts in its answer.

## Terminal

You can open up to four tabs. Each tab opens your own Bash shell in `/workspace`. Changes there affect the agent's files immediately. Coordinate edits with the agent. **End shell** stops the session and its jobs. After a disconnect, reconnect to the same tab in the same session within 45 seconds. Output produced while detached is lost. A container restart or expired verification ends the shell.

The shell runs as `10001:10001` with a clean environment, history disabled and a temporary home. File permissions still apply, so some agent-owned files may be read-only. Landlock restricts file access to the workspace, the private temporary directory, system programs, configuration and selected devices. These rules deny reads of agent homes, runtime tokens and other agents’ workspaces. The shell shares the agent container's network. Keep credentials out of workspace files.

## Desktop

Open **Desktop** to view the XFCE desktop. Choose **Take control** to send input when allowed, then **Release control** to resume viewing. Only one signed-in session can connect to an agent's desktop at a time. Coordinate with the agent before taking over.

XFCE works with Google Chrome turned off. Use the panel to open Thunar for files, Mousepad for text or XFCE Terminal for a shell. These applications share a private desktop home. **Desktop files are temporary** and disappear when the container is removed. For persistent agent files, use the **Files** and **Terminal** tabs. Desktop applications cannot access `/workspace`.

### Agent control of XFCE

**Let the agent control the desktop** is on by default for agents without saved workspace settings. Saved settings keep their previous permissions. To revoke access, turn the switch off in the agent settings and save with your passkey. After enabling access, start a new chat session so the backend discovers the tools. The desktop starts on demand, even with Google Chrome off. Changing the live settings can close open desktop programs, so save your work first.

The agent can send screenshots of the entire container desktop to the model. Keep private data off screen. Take control to pause these tools, including screenshots. Already launched applications continue running. This setting governs the MCP tools only. It does not sandbox arbitrary commands inside the agent container or grant access to the host display.

- `computer_status` reports availability without starting XFCE.
- `computer_screenshot` returns a PNG. `computer_move`, `computer_click` and `computer_drag` use pixels from the top left. `computer_scroll` acts at the pointer.
- `computer_press_key` sends a key or shortcut such as `ctrl+a`. `computer_type` sends up to 256 printable ASCII characters per call. Use the Files tab for documents with other characters.

### Browser

Google Chrome is installed on every agent image. It is the default HTTP and HTTPS handler and is off until you enable Browser. The panel icon raises the running window. The agent receives instructions to use the shared browser, avoid headless sessions and pause for owner login. This guidance cannot prevent a program with shell access from installing other software.

The agent can use `ta browser mcp` to navigate, inspect, click, type, scroll, switch tabs and capture a screenshot. Enable **Browser** in the agent settings and start a new chat session if an older session lacks the tools. The browser and the viewer share one display. Manual control blocks new commands through the browser tools until you release it. It does not stop scripts already running on a page or other programs in the container.

For a manual sign-in, choose **Take control** before entering anything. Check the URL and use a low-privilege test account. Release control only when the agent may use the signed-in session. Taking control blocks new tool calls but does not isolate a session from programs running in the container. Sign out when finished.

The display uses local Unix sockets. Clipboard transfer and client-driven resizing are disabled. The browser uses a private debugging pipe and a separate user with Landlock filesystem restrictions. It shares the container network. Keep browser activity free of secrets. Pages, screenshots and tool responses can become part of the chat or model context. Closing the viewer releases control. The desktop stops after the configured idle period with no clients. Its browser profile can persist until the container is removed.

## Files

Browse the agent's workspace, preview files as plain text or download them. Preview shows up to 128 KiB. Both preview and download require a regular file of at most 8 MiB with a single link. The server skips symbolic links and scans up to 500 entries per folder. A missing file may have moved or exceeded a limit. Refresh the folder before retrying.

## Settings and operation

In agent settings, choose which workspace features are available. Terminal, desktop and desktop control default to enabled. Browser automation requires explicit opt-in. Google Chrome runs under a separate user without its own sandbox. Only enable it for trusted sites and avoid signing in or entering secrets. Desktop resolution defaults to 1280×800 and the idle timeout defaults to ten minutes (1–60). Saving requires fresh passkey verification and closes the agent's open workspace connections.

- Follow [host setup](host-setup.md) to rebuild the agent image and update the server together. Restart the agent to pick up the image. Keep the public origin and HTTPS proxy consistent with the passkey configuration.
- Forward WebSocket upgrades for `/api/live/:id/terminal` and `/api/live/:id/desktop` as well as `/ws`. Keep the launcher and agent API private. No extra public port is needed.
- If the terminal disconnects immediately, run `bun images/agent/live-terminal-smoke.mjs` from the repository root with the local agent image. It uses disposable containers with networking disabled. The host must support Landlock and allow the image to drop privileges. The shell refuses to start if isolation fails.
- If a connection is refused, check verification, container status and the agent's feature settings. Close unused tabs before retrying. The server allows eight live connections per agent and sixteen overall.
