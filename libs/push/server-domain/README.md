# @taube-bot/push/server-domain

## Purpose

Encrypted per-device notifications using Web Push.

## Public API

Agent events carry the stable agent ID for a same-origin chat link. A tap navigates the most recently focused app window or opens a new one.

createPush({db, subject}) returns status, save, remove, notify and deliver. PushNotify accepts a PushEvent. The optional send port replaces network delivery in tests. encryptedRequest builds a signed request.

## Tests

`bun nx test push-server-domain`. Language, filtering, encrypted payloads, stale responses and dead devices.
