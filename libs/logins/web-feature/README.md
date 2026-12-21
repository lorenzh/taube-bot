# @taube-bot/logins/web-feature

## Purpose

The owner starts and cancels backend logins and sees the last turn timestamps, session modes and current device challenge in server settings.

## Public API

Load `LoginPage` on an authenticated route with the `LOGIN_FORMATS` signal. The page polls every two seconds while the user has an active challenge. A code is read from the password control once and cleared before sending.

## Tests

`bun nx test logins-web-feature` covers the code input. The browser suite uses the real preferences API and a synthetic login challenge.
