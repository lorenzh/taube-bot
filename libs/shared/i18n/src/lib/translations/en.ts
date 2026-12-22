import type { de } from './de';
import type { Messages } from './messages';

export const en: Messages<typeof de> = {
  app: {
    title: 'Taube Bot',
    search: 'Search',
    settings: 'Settings',
  },
  selectRow: {
    search: 'Search',
    close: 'Close',
    noMatches: 'No matches',
  },
  errors: {
    'vault-client': { failed: 'The request failed. Please try again.' },
    unknown: 'Unknown error ({{code}})',
    shared: {
      'invalid-input': 'The input is invalid.',
    },
    auth: {
      unauthenticated: 'Please sign in.',
      'setup-token-invalid': 'The setup token is invalid or has expired.',
      'last-passkey': 'The last passkey cannot be removed.',
      'passkey-not-found': 'This passkey does not exist.',
      'device-not-found': 'This device does not exist.',
    },
    'auth-client': {
      cancelled: 'The passkey prompt was dismissed or timed out.',
      unsupported: 'This browser does not support passkeys.',
      'already-registered': 'This device already has a passkey for Taube Bot.',
      network: 'The server does not answer.',
      'rate-limited': 'Too many attempts. Please wait a moment.',
      failed: 'That did not work. Please try again.',
    },
    // Server settings of the settings page (spec §11.3).
    settings: {
      'host-unavailable':
        'The memory of the host is not known right now. The number of containers and the memory can only change once the launcher answers.',
      'save-failed': 'The setting could not be saved. Please try again.',
    },
    'settings-client': {
      network: 'The server does not answer.',
      failed: 'That did not work. Please try again.',
    },
    // Failures of the chat requests that have no code of the server (spec §11.1).
    'chat-client': {
      network: 'The server does not answer.',
      failed: 'That did not work. Please try again.',
    },
    agents: {
      'not-found': 'This agent does not exist.',
      'invalid-name': 'The name needs at least one letter or digit.',
      'reserved-id': 'This name belongs to the built-in agent Taube.',
      'taube-undeletable': 'The built-in agent Taube cannot be deleted.',
      'turn-running': 'Wait until the agent finishes before changing the backend, model or effort.',
      'delete-failed': 'The agent could not be deleted. Please try again.',
      'system-rules-too-large': 'The system rules are larger than 16 KB.',
      'global-instruction-too-large': 'The global instruction is larger than 16 KB.',
      'file-write-failed': 'A file of the agent could not be written.',
      'setup-failed': 'The setup script failed.',
      'setup-script-too-large': 'The setup script is larger than 1 MiB and does not run.',
      'setup-timed-out': 'The setup script ran longer than 15 minutes.',
    },
    chat: {
      'dispatch-uncertain':
        'It is unclear whether the agent received this message. Check the answer, then send it again if needed.',
      'session-not-found': 'This session is no longer available.',
      'session-busy': 'This agent has unfinished work. Try again when it finishes.',
      'session-unavailable': 'This session cannot be resumed.',
      'agent-deleting': 'This agent is being deleted and takes no new messages.',
      'turn-failed': 'This answer broke off because of an error on the server.',
      'stop-failed': 'The agent could not be stopped cleanly; the answer ends here.',
      'agent-not-found': 'This agent no longer exists.',
      'message-not-found': 'This chat message no longer exists.',
      'no-turn-running': 'The agent is not working on anything right now.',
      'login-expired': 'Login expired. Sign in to the backend again.',
      'memory-registration-failed':
        'Sign-in or memory tool setup failed. Check the backend login or start a new session without memory.',
      'dispatch-failed': 'The message could not be handed to the agent.',
      'run-failed': 'The agent could not finish this answer.',
      'run-lost': 'The end of this answer could not be read.',
      'session-mode-missing': 'Check the session mode under Settings → Backend logins.',
      'answer-too-large': 'The answer is too long to store.',
      'continue-failed':
        'The backend could not resume. It will continue with recent messages from this session.',
    },
    queue: {
      'not-found': 'This message no longer exists.',
      'content-too-large': 'The message is too long.',
      'invalid-kind': 'This kind of entry is not allowed here.',
      'invalid-feedback-session': 'The sub-agent session is invalid.',
      'invalid-transition': 'The message cannot take this status now.',
      'turn-running': 'The agent is working right now.',
      'entry-waiting': 'A message is still waiting.',
      'feedback-limit': 'Too many sub-agent reports in the last hour.',
    },
    audit: {
      'invalid-event': 'This audit event is invalid and was not recorded.',
      'secret-field-change': 'Secret values are never recorded in the audit.',
    },
    vault: {
      'not-found': 'This vault entry does not exist.',
      'name-taken': 'A vault entry with this name already exists.',
      'field-name-taken': 'An open field cannot take the name of a secret field.',
      'field-not-found': 'This entry has no secret field of that name.',
      'value-missing': 'A secret value of this entry is not set yet.',
      'key-lost': 'This value was saved with a vault key that is gone. Please set it again.',
      'key-missing': 'The vault key is missing on the server. The vault is unavailable.',
      'decrypt-failed': 'A stored value could not be decrypted. Please set it again.',
      'rules-changed':
        'The agent changed type, host, programs or open fields. Please review them and set the value again.',
      'rules-locked': 'Only you can change host, type and programs once a value is set.',
      'interpreter-not-allowed': 'Only you can allow a shell or interpreter.',
      'interpreter-needs-confirmation':
        'Please confirm that a shell or interpreter may use this value.',
      'entry-limit': 'This agent already has 50 vault entries.',
      'daily-limit': 'This agent created 10 vault entries within 24 hours.',
      'not-requested': 'Only an open request can be rejected.',
      'agent-not-found': 'This agent does not exist.',
      'program-not-allowed': 'This program is not on the program list of the vault entry.',
      'command-blocked': 'This command could show the secret value and is blocked.',
      'host-not-allowed': 'The command names a host other than the host of the vault entry.',
      'command-too-long': 'The command is too long to be recorded in the audit.',
      'run-limit': 'This agent already runs 4 commands with vault values.',
      'run-unavailable': 'The agent container is not running.',
      'run-failed': 'The command could not be run to its end.',
      'run-timeout': 'The command reached its time limit and was stopped.',
    },
    runtime: {
      'memory-over-budget': 'The container memory exceeds the agent budget.',
      'invalid-memory-input': 'The memory input is not a usable number.',
      'lock-timeout': 'The agent was busy for too long. Please try again.',
    },
    realtime: {
      unauthenticated: 'Please sign in to receive live updates.',
      'invalid-resume': 'The connection for live updates is invalid.',
      'session-ended': 'The session has ended. Please sign in again.',
      'invalid-event': 'A live update was invalid and was dropped.',
      'event-too-large': 'A live update was too large and was dropped.',
      'too-many-connections': 'Too many open connections for live updates.',
      'session-check-failed': 'The session could not be checked. Reconnecting.',
    },
    db: {
      'migration-failed': 'The database could not be updated.',
      'backup-failed': 'The backup before the database update failed.',
      'migrations-unreadable': 'The database updates cannot be read.',
    },
  },
};
