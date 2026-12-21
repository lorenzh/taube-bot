import type { de } from './de';
import type { Messages } from './messages';

export const en: Messages<typeof de> = {
  app: {
    title: 'Taube Bot',
    settings: 'Settings',
  },
  startPage: {
    heading: 'Agents',
    serverStatus: 'Server: {{status}}',
    status: {
      checking: 'checking',
      reachable: 'reachable',
      unreachable: 'unreachable',
    },
  },
  chatPage: {
    heading: 'Chat',
    agent: 'Agent {{id}}',
  },
  settings: {
    heading: 'Settings',
    device: {
      heading: 'This device',
      hint: 'Stored only on this device.',
    },
    server: {
      heading: 'Server',
      hint: 'Applies to all devices.',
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
  },
  selectRow: {
    search: 'Search',
    close: 'Close',
    noMatches: 'No matches',
  },
  errors: {
    unknown: 'Unknown error ({{code}})',
    shared: {
      'invalid-input': 'The input is invalid.',
    },
    auth: {
      unauthenticated: 'Please sign in.',
      'setup-token-invalid': 'The setup link is invalid or has expired.',
      'last-passkey': 'The last passkey cannot be removed.',
      'passkey-not-found': 'This passkey does not exist.',
      'device-not-found': 'This device does not exist.',
    },
    agents: {
      'not-found': 'This agent does not exist.',
      'invalid-name': 'The name needs at least one letter or digit.',
      'reserved-id': 'This name belongs to the built-in agent Taube.',
      'taube-undeletable': 'The built-in agent Taube cannot be deleted.',
      'turn-running': 'The backend cannot change while the agent is working.',
      'delete-failed': 'The agent could not be deleted. Please try again.',
    },
    db: {
      'migration-failed': 'The database could not be updated.',
      'backup-failed': 'The backup before the database update failed.',
      'migrations-unreadable': 'The database updates cannot be read.',
    },
  },
};
