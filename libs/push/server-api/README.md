# @taube-bot/push/server-api

## Purpose

Authenticated routes under /api/push.

## Public API

createPushRoutes(service, guard) guards GET (public VAPID key and approval availability), PUT (subscribe or update) and DELETE (unsubscribe). Request bodies are limited to 8 KiB.

## Tests

`bun nx test push-server-api`. Session gate and body size limits.
