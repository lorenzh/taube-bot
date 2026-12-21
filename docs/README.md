# Documentation

Taube Bot is a self-hosted AI assistant for one user. It runs on a Linux host with Docker and drives coding agents through the [Taube](https://github.com/lorenzh/taube) CLI.

Most of the system is still a design. Sections and map rows of planned parts are marked `(planned)`; everything else exists in the repository.

## Development

| Document                                    | Content                                                          |
| ------------------------------------------- | ---------------------------------------------------------------- |
| [Development guide](development/README.md)  | Setup, commands, dev mode, CI, how a change gets in              |
| [Architecture](development/architecture.md) | Services, networks, rights, container lifecycle, data, repo map  |
| [Tech stack](development/tech-stack.md)     | Tools and libraries, why each one, what is installed and planned |
| [Conventions](development/conventions.md)   | TypeScript, code structure, Angular, server, UI, time and format |
| [Testing](development/testing.md)           | Test levels, which tests to write, E2E on Chrome                 |
| [Robustness](development/robustness.md)     | Checklist of the defects that reviews found most often           |

## Operation

| Document                    | Content                                                                     |
| --------------------------- | --------------------------------------------------------------------------- |
| [Host setup](host-setup.md) | Install on a Linux host: secrets, `DATA`, building the images, nginx, start |

Guides for backup and updates follow.
