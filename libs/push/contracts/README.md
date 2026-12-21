# @taube-bot/push/contracts

## Purpose

Schemas for the push preferences of a Chrome device (§11.6).

## Public API

PushSubscription, RemoveSubscription, PushStatus, PushTopics, DEFAULT_TOPICS and PUSH_PATH. Endpoints are limited to HTTPS on FCM.

## Tests

`bun nx test push-contracts`. Device preferences, endpoint restrictions and sizes.
