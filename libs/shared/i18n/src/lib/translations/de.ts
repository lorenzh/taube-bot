// Texts of the app shell, the shared UI and the error codes, in German, the start and
// fallback language. Keys are grouped by the part of the app that shows them; error codes
// sit under `errors` with the code as path (`errors.db.migration-failed`).
export const de = {
  app: {
    title: 'Taube Bot',
    search: 'Suche',
    settings: 'Einstellungen',
  },
  selectRow: {
    search: 'Suchen',
    close: 'Schließen',
    noMatches: 'Keine Treffer',
  },
  errors: {
    'vault-client': { failed: 'Die Anfrage ist fehlgeschlagen. Bitte erneut versuchen.' },
    unknown: 'Unbekannter Fehler ({{code}})',
    shared: {
      'invalid-input': 'Die Eingabe ist ungültig.',
    },
    auth: {
      unauthenticated: 'Bitte melde dich an.',
      'setup-token-invalid': 'Der Einrichtungs-Token ist ungültig oder abgelaufen.',
      'last-passkey': 'Der letzte Passkey lässt sich nicht entfernen.',
      'passkey-not-found': 'Diesen Passkey gibt es nicht.',
      'device-not-found': 'Dieses Gerät gibt es nicht.',
    },
    // Failures of the browser's own passkey prompt and of the connection (spec §11.4).
    'auth-client': {
      cancelled: 'Die Passkey-Abfrage wurde abgebrochen oder ist abgelaufen.',
      unsupported: 'Dieser Browser unterstützt keine Passkeys.',
      'already-registered': 'Dieses Gerät hat schon einen Passkey für Taube Bot.',
      network: 'Der Server antwortet nicht.',
      'rate-limited': 'Zu viele Versuche. Bitte warte kurz.',
      failed: 'Das hat nicht geklappt. Bitte versuche es erneut.',
    },
    // Server settings of the settings page (spec §11.3).
    settings: {
      'host-unavailable':
        'Der Arbeitsspeicher des Hosts ist gerade nicht bekannt. Anzahl und Speicher der Container lassen sich erst ändern, wenn der Launcher antwortet.',
      'save-failed': 'Die Einstellung konnte nicht gespeichert werden. Bitte versuche es erneut.',
    },
    'settings-client': {
      network: 'Der Server antwortet nicht.',
      failed: 'Das hat nicht geklappt. Bitte versuche es erneut.',
    },
    // Failures of the chat requests that have no code of the server (spec §11.1).
    'chat-client': {
      network: 'Der Server antwortet nicht.',
      failed: 'Das hat nicht geklappt. Bitte versuche es erneut.',
    },
    agents: {
      'not-found': 'Diesen Agent gibt es nicht.',
      'invalid-name': 'Der Name braucht mindestens einen Buchstaben oder eine Ziffer.',
      'reserved-id': 'Dieser Name gehört zum eingebauten Agent Taube.',
      'taube-undeletable': 'Der eingebaute Agent Taube lässt sich nicht löschen.',
      'turn-running':
        'Warte, bis der Agent fertig ist, bevor du Backend, Modell oder Denkaufwand änderst.',
      'delete-failed': 'Der Agent konnte nicht gelöscht werden. Bitte erneut versuchen.',
      'system-rules-too-large': 'Die Systemregeln sind größer als 16 KB.',
      'global-instruction-too-large': 'Die globale Anweisung ist größer als 16 KB.',
      'file-write-failed': 'Eine Datei des Agents konnte nicht geschrieben werden.',
      'setup-failed': 'Das Setup-Skript ist fehlgeschlagen.',
      'setup-script-too-large': 'Das Setup-Skript ist größer als 1 MiB und wird nicht ausgeführt.',
      'setup-timed-out': 'Das Setup-Skript lief länger als 15 Minuten.',
    },
    chat: {
      'dispatch-uncertain':
        'Unklar, ob der Agent diese Nachricht erhalten hat. Prüfe die Antwort und sende sie bei Bedarf erneut.',
      'session-not-found': 'Diese Session ist nicht mehr verfügbar.',
      'session-busy': 'Für diesen Agenten laufen noch Aufträge. Versuche es danach erneut.',
      'session-unavailable': 'Diese Session kann nicht fortgesetzt werden.',
      'agent-deleting': 'Dieser Agent wird gerade gelöscht und nimmt keine Nachrichten mehr an.',
      'turn-failed': 'Diese Antwort brach wegen eines Fehlers auf dem Server ab.',
      'stop-failed': 'Der Agent ließ sich nicht sauber stoppen; die Antwort endet hier.',
      'agent-not-found': 'Diesen Agenten gibt es nicht mehr.',
      'message-not-found': 'Diese Chat-Nachricht gibt es nicht mehr.',
      'no-turn-running': 'Der Agent arbeitet gerade an nichts.',
      'login-expired': 'Login abgelaufen. Melde das Backend erneut an.',
      'memory-registration-failed':
        'Anmeldung oder Einrichtung der Memory-Tools fehlgeschlagen. Prüfe die Backend-Anmeldung oder starte eine neue Session ohne Erinnerungen.',
      'dispatch-failed': 'Die Nachricht konnte dem Agenten nicht übergeben werden.',
      'run-failed': 'Der Agent konnte diese Antwort nicht beenden.',
      'run-lost': 'Das Ende dieser Antwort konnte nicht gelesen werden.',
      'session-mode-missing': 'Prüfe den Sitzungsmodus unter Einstellungen → Backend-Logins.',
      'answer-too-large': 'Die Antwort ist zu lang zum Speichern.',
      'continue-failed':
        'Das Backend konnte die Session nicht fortsetzen. Es arbeitet mit den letzten Nachrichten dieser Session weiter.',
    },
    queue: {
      'not-found': 'Diese Nachricht gibt es nicht mehr.',
      'content-too-large': 'Die Nachricht ist zu lang.',
      'invalid-kind': 'Diese Art von Eintrag ist hier nicht erlaubt.',
      'invalid-feedback-session': 'Die Sitzung des Sub-Agents ist ungültig.',
      'invalid-transition': 'Die Nachricht kann diesen Status gerade nicht annehmen.',
      'turn-running': 'Der Agent arbeitet gerade.',
      'entry-waiting': 'Eine Nachricht wartet noch.',
      'feedback-limit': 'Zu viele Rückmeldungen von Sub-Agents in der letzten Stunde.',
    },
    audit: {
      'invalid-event': 'Dieses Audit-Ereignis ist ungültig und wurde nicht aufgezeichnet.',
      'secret-field-change': 'Geheime Werte werden nie im Audit aufgezeichnet.',
    },
    vault: {
      'not-found': 'Diesen Vault-Eintrag gibt es nicht.',
      'name-taken': 'Ein Vault-Eintrag mit diesem Namen existiert schon.',
      'field-name-taken': 'Ein offenes Feld kann nicht wie ein geheimes Feld heißen.',
      'field-not-found': 'Dieser Eintrag hat kein geheimes Feld mit diesem Namen.',
      'value-missing': 'Ein geheimer Wert dieses Eintrags fehlt noch.',
      'key-lost':
        'Dieser Wert wurde mit einem verlorenen Vault-Schlüssel gespeichert. Bitte neu setzen.',
      'key-missing': 'Der Vault-Schlüssel fehlt auf dem Server. Der Vault ist nicht verfügbar.',
      'decrypt-failed': 'Ein gespeicherter Wert ließ sich nicht entschlüsseln. Bitte neu setzen.',
      'rules-changed':
        'Der Agent hat Typ, Host, Programme oder offene Felder geändert. Bitte prüfe sie und setze den Wert erneut.',
      'rules-locked': 'Host, Typ und Programme änderst nach dem Setzen nur du.',
      'interpreter-not-allowed': 'Nur du kannst eine Shell oder einen Interpreter erlauben.',
      'interpreter-needs-confirmation':
        'Bitte bestätige, dass eine Shell oder ein Interpreter diesen Wert nutzen darf.',
      'entry-limit': 'Dieser Agent hat schon 50 Vault-Einträge.',
      'daily-limit': 'Dieser Agent hat in 24 Stunden 10 Vault-Einträge angelegt.',
      'not-requested': 'Nur eine offene Anfrage kann abgelehnt werden.',
      'agent-not-found': 'Diesen Agent gibt es nicht.',
      'program-not-allowed':
        'Dieses Programm steht nicht auf der Programmliste des Vault-Eintrags.',
      'command-blocked': 'Dieser Befehl könnte den geheimen Wert zeigen und ist gesperrt.',
      'host-not-allowed': 'Der Befehl nennt einen anderen Host als den des Vault-Eintrags.',
      'command-too-long': 'Der Befehl ist zu lang für das Audit.',
      'run-limit': 'Dieser Agent führt schon 4 Befehle mit Vault-Werten aus.',
      'run-unavailable': 'Der Container des Agenten läuft nicht.',
      'run-failed': 'Der Befehl konnte nicht zu Ende ausgeführt werden.',
      'run-timeout': 'Der Befehl hat sein Zeitlimit erreicht und wurde gestoppt.',
    },
    runtime: {
      'memory-over-budget': 'Der Speicher der Container übersteigt das Budget der Agents.',
      'invalid-memory-input': 'Die Speicherangabe ist keine brauchbare Zahl.',
      'lock-timeout': 'Der Agent war zu lange beschäftigt. Bitte erneut versuchen.',
    },
    realtime: {
      unauthenticated: 'Bitte melde dich an, um Live-Updates zu erhalten.',
      'invalid-resume': 'Die Verbindung für Live-Updates ist ungültig.',
      'session-ended': 'Die Sitzung ist beendet. Bitte melde dich erneut an.',
      'invalid-event': 'Ein Live-Update war ungültig und wurde verworfen.',
      'event-too-large': 'Ein Live-Update war zu groß und wurde verworfen.',
      'too-many-connections': 'Zu viele offene Verbindungen für Live-Updates.',
      'session-check-failed':
        'Die Sitzung konnte nicht geprüft werden. Die Verbindung wird neu aufgebaut.',
    },
    db: {
      'migration-failed': 'Die Datenbank konnte nicht aktualisiert werden.',
      'backup-failed': 'Die Sicherung vor dem Aktualisieren der Datenbank ist fehlgeschlagen.',
      'migrations-unreadable': 'Die Aktualisierungen der Datenbank sind nicht lesbar.',
    },
  },
} as const;
