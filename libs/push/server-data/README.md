# @taube-bot/push/server-data

## Purpose

Stores VAPID credentials and up to 64 subscriptions.

## Public API

pushRepository(db) provides keys, list, save, remove and expire. Refreshing a device gives it a new ID so an old provider response cannot expire it.

## Tests

`bun nx test push-server-data`. VAPID persistence across openings.
