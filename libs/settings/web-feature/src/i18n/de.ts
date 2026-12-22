// Texts of the settings page, in German. Registered as the Transloco scope `settings`, so keys
// read `settings.heading`. Error texts live in the root translations.
export const de = {
  heading: 'Einstellungen',
  skills: 'Globale Skills',
  memories: 'Globale Erinnerungen',
  context: 'Kontext & Memory',
  logins: 'Backend-Logins',
  routines: 'Routinen',
  backup: {
    title: 'Datensicherung',
    pending: 'Seit Serverstart noch keine Sicherung',
    running: 'Sicherung läuft',
    failed: 'Sicherung fehlgeschlagen',
    success: 'Sicherung erfolgreich',
    next: 'Nächste Sicherung',
    unknown: 'Status nicht verfügbar',
  },
  push: {
    title: 'Push auf diesem Gerät',
    hint: 'Sprache und Formate werden mit dem Abo gespeichert.',
    finished: 'Agent fertig und Mitteilungen',
    routines: 'Routinen',
    approvals: 'Freigaben',
    errors: 'Fehler',
    logins: 'Logins',
    warning: 'Kein Gerät erhält Push für Vorschläge und Vault-Anfragen.',
    unsupported: 'Push ist in diesem Browser nicht verfügbar.',
    error: 'Push konnte nicht aktualisiert werden. Prüfe Verbindung und Berechtigung.',
  },
  vault: 'Vault',
  audit: 'Audit',
  areas: {
    label: 'Bereich',
    device: 'Dieses Gerät',
    server: 'Server',
  },
  device: {
    heading: 'Dieses Gerät',
    hint: 'Gespeichert nur auf diesem Gerät.',
    install: 'App installieren',
    installError: 'Installation konnte nicht gestartet werden.',
    appearance: 'Darstellung',
    formats: 'Sprache und Formate',
    chat: 'Chat',
  },
  server: {
    heading: 'Server',
    hint: 'Gespeichert auf dem Server, gilt für alle Geräte.',
    offline: 'Ohne Verbindung zum Server sind diese Einstellungen nur lesbar.',
    loading: 'Einstellungen werden geladen …',
    retry: 'Erneut laden',
    operation: 'Betrieb',
    idle: {
      label: 'Ruhezeit',
      unit: 'min',
      description:
        'Ein Agent-Container stoppt, wenn er so lange nichts zu tun hatte. Möglich sind 5 bis 120 Minuten.',
    },
    maxRunning: {
      label: 'Laufende Container',
      description: 'So viele Agent-Container laufen höchstens gleichzeitig.',
    },
    memory: {
      label: 'Speicher pro Container',
      unit: 'GB',
      note: 'Gilt ab dem nächsten Start eines Containers. Laufende Container behalten ihr Limit.',
      fits: 'Mit {{count}} Containern passen bis zu {{memory}} GB pro Container (Budget der Agents: {{budget}} GB).',
      noneFits:
        'Mit {{count}} Containern passt nicht einmal das Minimum von {{min}} GB in das Budget der Agents von {{budget}} GB.',
      low: 'Unter 3 GB passen weniger Sub-Agents gleichzeitig. Vorschlag für Taube-Sessions pro Container: {{sessions}}.',
      hostUnknown:
        'Der Speicher des Hosts ist gerade nicht bekannt. Container-Zahl und Speicher lassen sich erst ändern, wenn der Launcher antwortet.',
    },
  },
  numberRow: {
    range: 'Bitte eine ganze Zahl von {{min}} bis {{max}} eingeben.',
  },
  theme: {
    label: 'Design',
    system: { label: 'System', description: 'Folgt der Einstellung dieses Geräts' },
    light: { label: 'Hell', description: 'Immer helle Farben' },
    dark: { label: 'Dunkel', description: 'Immer dunkle Farben' },
  },
  language: {
    label: 'Sprache',
    de: { label: 'Deutsch', description: 'Oberfläche auf Deutsch' },
    en: { label: 'English', description: 'Oberfläche auf Englisch' },
  },
  timeZone: {
    label: 'Zeitzone der Anzeige',
    server: { label: 'wie Server', description: 'Zeiten in der Zeitzone des Servers' },
    device: { label: 'wie dieses Gerät', description: 'Zeiten in der Zeitzone dieses Geräts' },
  },
  dateFormat: {
    label: 'Datumsformat',
    locale: { label: 'nach Sprache', description: 'Das übliche Format der Sprache' },
    dmy: { label: 'TT.MM.JJJJ', description: 'Zum Beispiel 21.12.2026' },
    ymd: { label: 'JJJJ-MM-TT', description: 'Zum Beispiel 2026-12-21' },
    mdy: { label: 'MM/TT/JJJJ', description: 'Zum Beispiel 12/21/2026' },
  },
  timeFormat: {
    label: 'Uhrzeit',
    locale: { label: 'nach Sprache', description: 'Das übliche Format der Sprache' },
    h24: { label: '24 Stunden', description: 'Zum Beispiel 18:30' },
    h12: { label: '12 Stunden', description: 'Zum Beispiel 6:30 nachm.' },
  },
  numberFormat: {
    label: 'Zahlenformat',
    locale: { label: 'nach Sprache', description: 'Das übliche Format der Sprache' },
    dotComma: { label: '1.234,5', description: 'Punkt trennt Tausender, Komma die Dezimalstelle' },
    commaDot: { label: '1,234.5', description: 'Komma trennt Tausender, Punkt die Dezimalstelle' },
    spaceComma: {
      label: '1 234,5',
      description: 'Leerzeichen trennt Tausender, Komma die Dezimalstelle',
    },
  },
  example: 'Beispiel: {{date}} und {{number}}',
  chat: {
    toolCalls: {
      label: 'Tool-Aufrufe eingeklappt',
      description: 'Im Chat sind Tool-Aufrufe zugeklappt, bis du sie öffnest.',
    },
    enterSends: {
      label: 'Enter sendet',
      description: 'Sonst beginnt Enter eine neue Zeile.',
    },
  },
} as const;
