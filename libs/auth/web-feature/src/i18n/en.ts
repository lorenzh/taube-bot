import type { Messages } from '@taube-bot/shared/i18n';
import type { de } from './de';

// Texts of the auth pages and settings sections, in English.
export const en: Messages<typeof de> = {
  login: {
    heading: 'Sign in',
    hint: 'Sign in with your passkey. Your device asks for a fingerprint, your face or a PIN.',
    submit: 'Sign in with passkey',
    setupLink: 'Enter a setup token',
  },
  setup: {
    heading: 'Setup',
    hint: 'Create a passkey. The server shows the setup token in its log, for 30 minutes. After losing every passkey, create a new one with taube-bot-admin setup-token.',
    token: 'Setup token',
    name: 'Passkey name',
    defaultName: 'My device',
    submit: 'Create passkey',
  },
  passkeys: {
    heading: 'Passkeys',
    hint: 'You sign in with a passkey. A second passkey on another device keeps you from being locked out.',
    recommend:
      'Add a second passkey, ideally on another device. With only one passkey, you can only get back in through the server after losing it.',
    onlyOne: 'The last passkey cannot be removed.',
    created: 'Added on {{date}}',
    rename: 'Rename',
    save: 'Save',
    cancel: 'Cancel',
    remove: 'Remove',
    confirmRemove: 'Remove this passkey? Devices that signed in with it are signed out.',
    unnamed: 'Passkey',
    add: {
      label: 'Name of the new passkey',
      submit: 'Add passkey',
    },
  },
  limits: {
    nameTooLong: 'The name can have at most {{max}} characters.',
    tokenTooLong: 'The token can have at most {{max}} characters.',
  },
  devices: {
    heading: 'Devices',
    hint: 'These devices are signed in. A sign-in ends after 30 days without use.',
    title: '{{browser}} on {{system}}',
    unknown: 'Unknown device',
    current: 'This device',
    passkey: 'Passkey {{name}}',
    lastActive: 'last active {{when}}',
    signOut: 'Sign out',
    signOutAll: 'Sign out everywhere',
  },
};
