// Startup on Linux. Preserve local discovery paths, even dangling symlinks.
// Pin each real directory before adding a link so a concurrent rename cannot
// redirect creation through a different parent.
import { closeSync, constants, mkdirSync, openSync, symlinkSync } from 'node:fs';

function linkSkills(path) {
  try {
    mkdirSync(path);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  const fd = openSync(path, constants.O_DIRECTORY | constants.O_NOFOLLOW | constants.O_RDONLY);
  try {
    symlinkSync('/opt/taube-skills/current', `/proc/self/fd/${fd}/skills`);
  } finally {
    closeSync(fd);
  }
}

// Grok reads user-level Claude skills before workspace trust. Use only the
// agent's private home. The Grok and Codex login folders are shared.
const [, , workspace, home] = process.argv;
const paths = [
  workspace + '/.agents',
  workspace + '/.claude',
  workspace + '/.grok',
  home + '/.claude',
];
for (const path of paths) {
  try {
    linkSkills(path);
  } catch (error) {
    if (error.code !== 'EEXIST') console.warn('Skipping skill discovery link for ' + path);
  }
}
