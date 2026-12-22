import type { Messages } from '@taube-bot/shared/i18n';
import type { de } from './de';

// Texts of the settings page, in English. Typed with the German texts, so a key missing in one
// language fails the type check.
export const en: Messages<typeof de> = {
  heading: 'Settings',
  skills: 'Global skills',
  memories: 'Global memories',
  context: 'Context & memory',
  logins: 'Backend logins',
  routines: 'Routines',
  backup: {
    title: 'Backup',
    pending: 'No backup since server startup',
    running: 'Backup in progress',
    failed: 'Backup failed',
    success: 'Backup successful',
    next: 'Next backup',
    unknown: 'Status unavailable',
  },
  push: {
    title: 'Push on this device',
    hint: 'Language and formats are stored with the subscription.',
    finished: 'Agent finished and messages',
    routines: 'Routines',
    approvals: 'Approvals',
    errors: 'Errors',
    logins: 'Logins',
    warning: 'No device receives push notifications for proposals and vault requests.',
    unsupported: 'Push is unavailable in this browser.',
    error: 'Could not update push. Check the connection and permissions.',
  },
  vault: 'Vault',
  audit: 'Audit',
  areas: {
    label: 'Area',
    device: 'This device',
    server: 'Server',
  },
  device: {
    heading: 'This device',
    hint: 'Stored on this device only.',
    install: 'Install app',
    installError: 'Installation could not be started.',
    appearance: 'Appearance',
    formats: 'Language and formats',
    chat: 'Chat',
  },
  server: {
    heading: 'Server',
    hint: 'Stored on the server, applies to all devices.',
    offline: 'Without a connection to the server these settings are read-only.',
    loading: 'Loading settings …',
    retry: 'Load again',
    operation: 'Operation',
    idle: {
      label: 'Idle time',
      unit: 'min',
      description: 'An agent container stops after this long without work. From 5 to 120 minutes.',
    },
    maxRunning: {
      label: 'Running containers',
      description: 'At most this many agent containers run at the same time.',
    },
    memory: {
      label: 'Memory per container',
      unit: 'GB',
      note: 'Applies from the next start of a container. Running containers keep their limit.',
      fits: 'With {{count}} containers, up to {{memory}} GB per container fit (agent budget: {{budget}} GB).',
      noneFits:
        'With {{count}} containers not even the minimum of {{min}} GB fits into the agent budget of {{budget}} GB.',
      low: 'Below 3 GB fewer sub-agents fit at once. Suggested Taube sessions per container: {{sessions}}.',
      hostUnknown:
        'The memory of the host is not known right now. The number of containers and the memory can only change once the launcher answers.',
    },
  },
  numberRow: {
    range: 'Please enter a whole number from {{min}} to {{max}}.',
  },
  theme: {
    label: 'Theme',
    system: { label: 'System', description: 'Follows the setting of this device' },
    light: { label: 'Light', description: 'Always light colours' },
    dark: { label: 'Dark', description: 'Always dark colours' },
  },
  language: {
    label: 'Language',
    de: { label: 'Deutsch', description: 'Interface in German' },
    en: { label: 'English', description: 'Interface in English' },
  },
  timeZone: {
    label: 'Display time zone',
    server: { label: 'like the server', description: 'Times in the time zone of the server' },
    device: { label: 'like this device', description: 'Times in the time zone of this device' },
  },
  dateFormat: {
    label: 'Date format',
    locale: { label: 'by language', description: 'The usual format of the language' },
    dmy: { label: 'DD.MM.YYYY', description: 'For example 21.12.2026' },
    ymd: { label: 'YYYY-MM-DD', description: 'For example 2026-12-21' },
    mdy: { label: 'MM/DD/YYYY', description: 'For example 12/21/2026' },
  },
  timeFormat: {
    label: 'Time',
    locale: { label: 'by language', description: 'The usual format of the language' },
    h24: { label: '24 hours', description: 'For example 18:30' },
    h12: { label: '12 hours', description: 'For example 6:30 PM' },
  },
  numberFormat: {
    label: 'Number format',
    locale: { label: 'by language', description: 'The usual format of the language' },
    dotComma: { label: '1.234,5', description: 'Dot groups thousands, comma marks decimals' },
    commaDot: { label: '1,234.5', description: 'Comma groups thousands, dot marks decimals' },
    spaceComma: { label: '1 234,5', description: 'Space groups thousands, comma marks decimals' },
  },
  example: 'Example: {{date}} and {{number}}',
  chat: {
    toolCalls: {
      label: 'Tool calls folded',
      description: 'In the chat, tool calls stay closed until you open them.',
    },
    enterSends: {
      label: 'Enter sends',
      description: 'Otherwise Enter starts a new line.',
    },
  },
};
