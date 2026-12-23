import { liveCommand } from './live';
import { browser } from './browser';
import { computerCommand } from './computer';
import { skills } from './skills';
import { memory } from './memory';
import { routines } from './routines';
import { subagents } from './subagents';
import type { Command } from '../command';
import { notifyCommand } from './notify';
import { taubeCommands } from './taube';
import { vaultCommands } from './vault';
import { vaultRunCommand } from './vault-run';

/** Every command of `ta`, in the order the help lists them (spec §4.2). */
export const COMMANDS: readonly Command[] = [
  notifyCommand,
  liveCommand,
  ...memory,
  ...skills,
  ...browser,
  computerCommand,
  subagents,
  ...routines,
  ...vaultCommands,
  vaultRunCommand,
  ...taubeCommands,
];
