# chat-web-ui

Dumb components of the agent list and the chat (spec §9.4, §11.1): they get data through inputs
and report through outputs, no stores, no requests. An agent answer is shown as Markdown
(`ta-markdown` of `@taube-bot/shared/markdown`); prompts and notices are plain text. Texts are Transloco keys `chat.*`, which `chat-web-feature` provides.

## Purpose

- The agent list: `AgentList` with `AgentRowView`, and `ContainerStatus` for the state pill.
- The chat: `ChatHeader`, `ChatTimeline` (day labels, session dividers, answers, tool calls,
  the answer that streams in), `WaitingList`, `ChatNotices` (start steps, failed container,
  new-session hint), `ChatAlert`, `ChatComposer`.

## Public API

`SourceView` (`ta-source-view`) highlights `text` as `language` (`markdown` or `bash`) for agent settings.
It renders only text in spans and preserves all markup. After 1023 spans the remainder stays plain.

`SourceEditor` (`ta-source-editor`) accepts `text`, `language`, an accessible `label` and optional `textareaId`, `disabled`, `invalid`, `placeholder` and `compact` inputs. It emits plain text through `edited`. The caller sets `invalid` on oversized drafts. A source layer follows the native textarea, which owns selection and undo. Screen readers only encounter the textarea.

`ChatHeader` emits `live` for the workspace and `history` for the session panel and opens settings and the context preview relative to the current agent chat. The timeline links resumed sections to the previous message. The message menu opens the recorded context or the memory editor.

`ChatTimeline` accepts the optional `cards` message template. `UserMessage` and `AgentAnswer` are also available individually for read-only conversations.

`AgentList`, `AgentRowView`, `ContainerStatus`, `ChatHeader`, `ChatTimeline`, `WaitingList`,
`ChatNotices`, `StartProgress`, `ContainerError`, `ChatAlert`, `ChatComposer`,
`ComposerBlock`.

## Tests

`bun nx test chat-web-ui` runs Vitest specs next to the components. They check plain-text
rendering, the buttons and their outputs, and the limits of the composer.
