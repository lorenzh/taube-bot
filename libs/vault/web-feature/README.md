# Vault and audit

## Purpose

Review requests in chat, manage entry rules and assignments, replace sealed values and inspect audit history.

## Public API

VaultPage and AuditPage run inside the authenticated routes. VaultRequests takes an agent ID and links pending requests to the review page. Secret drafts live in password controls until submission. The write request carries the displayed rules hash and the controls are cleared before dispatch.

## Tests

Run `bun nx test vault-web-feature` for field parsing, secret handling and filters. Chromium tests cover the user flow on desktop and mobile.
