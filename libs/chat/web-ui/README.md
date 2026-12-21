# chat-web-ui

Dumb components of the agent list and the chat (spec §9.4, §11.1): they get data through inputs
and report through outputs, no stores, no requests. Message text is plain text; Markdown
rendering comes later. Texts are Transloco keys `chat.*`, which `chat-web-feature` provides.

## Purpose

- The agent list: `AgentList` with `AgentRowView`, and `ContainerStatus` for the state pill.
- The chat: `ChatHeader`, `ChatTimeline` (day labels, session dividers, answers, tool calls,
  the answer that streams in), `WaitingList`, `ChatNotices` (start steps, failed container,
  choice after a pause), `ChatAlert`, `ChatComposer`.

## Public API

`AgentList`, `AgentRowView`, `ContainerStatus`, `ChatHeader`, `ChatTimeline`, `WaitingList`,
`ChatNotices`, `PauseChoice`, `StartProgress`, `ContainerError`, `ChatAlert`, `ChatComposer`,
`ComposerBlock`.

## Tests

`bun nx test chat-web-ui` runs Vitest specs next to the components. They check plain-text
rendering, the buttons and their outputs, and the limits of the composer.
