# Routine contracts

## Purpose

Validate the agent and owner commands and public history for scheduled turns (§7).

## Public API

`RoutineInput`, `RoutineCommand`, `Routine` and `RoutineAnswer` include runtime schemas. The authenticated request supplies the agent. Only the server sets the time zone.

## Tests

Run `bun nx test routines-contracts` for field limits and default policies.
