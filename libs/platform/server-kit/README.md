# @taube-bot/platform/server-kit

## Purpose

Server building blocks without a domain: configuration from the environment, clock, logger, static web app serving and the network rules of spec §8.2 and §11.5.

## Public API

- `loadConfig(env)`, `ServerConfig`, `ConfigError`: reads and checks the environment once at start; an invalid value returns its issues.
- `Clock`, `systemClock`, `createManualClock()`: time source and a manual clock for tests.
- `createLogger`, `Logger`, `LOG_LEVELS`: logger with fields.
- `serveWebApp(webDir)`: serves the built app; unknown paths without an extension get `index.html`. Only `GET` and `HEAD` outside `/api` and `/ws`. Every file carries the Content Security Policy (`CONTENT_SECURITY_POLICY_HEADER`), `X-Content-Type-Options` and `Referrer-Policy`.
- `checkOrigin(publicOrigin)`, `hasAllowedOrigin`: refuse state-changing requests from another origin.
- `clientAddress(c, edgeSubnet)`: trusts `X-Forwarded-*` only from the `edge` network.
- `rateLimit({ limit, windowMs, clock, key })`: fixed window per client, in memory.
- `restrictToSubnet(cidr)`, `isInSubnet`, `addressBucket`: subnet checks (agent API) and IPv6 `/64` bucketing.
- `SERVER_KIT_ERROR`, `ServerKitErrorCode`: error catalog.

## Tests

`bun nx test platform-server-kit`.
