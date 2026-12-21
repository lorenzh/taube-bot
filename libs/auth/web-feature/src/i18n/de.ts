// Texts of the auth pages and settings sections, in German. Registered as the Transloco
// scope `auth`, so keys read `auth.login.submit`. Error texts live in the root translations.
export const de = {
  login: {
    heading: 'Anmelden',
    hint: 'Melde dich mit deinem Passkey an. Dein Gerät fragt nach Fingerabdruck, Gesicht oder PIN.',
    submit: 'Mit Passkey anmelden',
    setupLink: 'Setup-Token eingeben',
  },
  setup: {
    heading: 'Einrichtung',
    hint: 'Lege einen Passkey an. Den Einrichtungs-Token zeigt der Server im Log, 30 Minuten lang. Nach einem Verlust aller Passkeys erzeugst du einen neuen mit taube-bot-admin setup-token.',
    token: 'Einrichtungs-Token',
    name: 'Name des Passkeys',
    defaultName: 'Mein Gerät',
    submit: 'Passkey anlegen',
  },
  passkeys: {
    heading: 'Passkeys',
    hint: 'Mit einem Passkey meldest du dich an. Ein weiterer Passkey auf einem anderen Gerät schützt vor einem Aussperren.',
    recommend:
      'Lege einen zweiten Passkey an, am besten auf einem anderen Gerät. Mit nur einem Passkey kommst du nach einem Verlust nur über den Server wieder hinein.',
    onlyOne: 'Der letzte Passkey lässt sich nicht entfernen.',
    created: 'Angelegt am {{date}}',
    rename: 'Umbenennen',
    save: 'Speichern',
    cancel: 'Abbrechen',
    remove: 'Entfernen',
    confirmRemove: 'Passkey entfernen? Geräte, die damit angemeldet wurden, werden abgemeldet.',
    unnamed: 'Passkey',
    add: {
      label: 'Name des neuen Passkeys',
      submit: 'Passkey hinzufügen',
    },
  },
  limits: {
    nameTooLong: 'Der Name darf höchstens {{max}} Zeichen haben.',
    tokenTooLong: 'Der Token darf höchstens {{max}} Zeichen haben.',
  },
  devices: {
    heading: 'Geräte',
    hint: 'Diese Geräte sind angemeldet. Eine Anmeldung endet nach 30 Tagen ohne Nutzung.',
    title: '{{browser}} auf {{system}}',
    unknown: 'Unbekanntes Gerät',
    current: 'Dieses Gerät',
    passkey: 'Passkey {{name}}',
    lastActive: 'zuletzt aktiv {{when}}',
    signOut: 'Abmelden',
    signOutAll: 'Alle abmelden',
  },
} as const;
