import type { Messages } from '@taube-bot/shared/i18n';
import type { de } from './de';

// Texts of the agent list and the chat, in English.
export const en: Messages<typeof de> = {
  list: {
    heading: 'Agents',
    loading: 'Loading agents …',
    reload: 'Reload',
    containersUnavailable:
      'This server starts no containers. Messages wait in the queue until a launcher runs.',
    subagents: '{{count}} sub-agents running',
  },
  mode: {
    orchestrator: 'Orchestrator',
    self: 'works on its own',
  },
  status: {
    stopped: 'stopped',
    starting: 'container starting',
    setup: 'setup running',
    ready: 'ready',
    working: 'working',
    workingSubagents: 'working · {{count}} sub-agents running',
    subagents: '{{count}} sub-agents running',
    error: 'Error: {{cause}}',
  },
  cause: {
    container: 'The container could not be started.',
    'container-exited': 'The container exited.',
    memory: 'The container ran out of memory.',
    'taube-config': 'The Taube configuration could not be written.',
    'setup-global': 'The global setup failed.',
    'setup-agent': "The agent's setup failed.",
    'login-missing': "The backend's login is missing.",
    'session-mode-missing': 'The session mode for Grok is missing.',
  },
  start: {
    title: 'Container starting',
    phase: {
      'waiting-for-slot': 'Waiting for a free slot',
      creating: 'Creating the container',
      'container-starting': 'Container starting',
      'taube-config': 'Taube configuration',
      'setup-global': 'Global setup running',
      'setup-agent': "Agent's setup running",
    },
    waiting: 'Your message waits in the queue and is sent as soon as the container is ready.',
  },
  containerError: {
    title: 'The container failed',
    output: 'Output of the setup',
  },
  reply: 'Reply',
  cancelQuote: 'Remove quote',
  retry: 'Try again',
  dismiss: 'Dismiss',
  tools: {
    summary: '{{count}} tool calls',
    more: '+{{count}} more',
  },
  kind: {
    routine: 'Routine',
    subagent: 'Feedback from sub-agents',
  },
  abort: {
    user: 'aborted',
    'time-limit': 'aborted (time limit)',
    'container-exited': 'aborted (container exited)',
    memory: 'aborted (out of memory)',
    unknown: 'aborted',
  },
  history: {
    older: 'Load older messages',
    newSession: 'New session',
    empty: 'No messages yet.',
    nextNew: 'The next message starts a new session.',
  },
  waiting: {
    state: 'waiting',
    discard: 'Discard',
    more: '+{{count}} more',
  },
  pause: {
    since: 'Pause · {{when}}',
    question: 'How should it go on?',
    continue: 'Continue',
    continueHint: 'Same session: the agent knows the whole history so far.',
    new: 'Start over',
    newHint: 'New session with the latest messages as a handover.',
  },
  composer: {
    label: 'Message to {{name}}',
    send: 'Send',
    stop: 'Stop',
    tooLong: 'The message may be at most {{max}} KiB long.',
    offline: 'You are offline. Sending works again when the connection is back.',
    deleting: 'This agent is being deleted and takes no more messages.',
  },
  page: {
    back: 'Back to the agent list',
    menu: 'Chat menu',
    newSession: 'Start a new session',
    loading: 'Loading the chat …',
    reload: 'Reload',
  },
};
