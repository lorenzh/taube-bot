# @taube-bot/logins/contracts

## Purpose

Share the strict backend command and display formats between the web app and server.

## Public API

`LoginCommand` accepts a backend and a fixed action. Only a Claude challenge accepts a line of input. `LoginStates` checks the display data and restricts links to provider HTTPS hosts.

## Tests

`bun nx test logins-contracts` checks the input constraints.
