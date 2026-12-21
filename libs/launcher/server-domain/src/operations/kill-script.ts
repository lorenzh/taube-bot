import { EXEC_ID_ENV } from '../template/template.constants';

/**
 * Docker has no call that ends an exec. Every exec gets `TAUBE_BOT_EXEC_ID` in its
 * environment, and child processes inherit it. This script runs in the same
 * container and signals every process whose environment carries the ID.
 * Arguments: `$1` the exec ID, `$2` the signal name; never part of the script text.
 */
export const KILL_SCRIPT = [
  'for dir in /proc/[0-9]*; do',
  `  if tr '\\0' '\\n' < "$dir/environ" 2>/dev/null | grep -qx "${EXEC_ID_ENV}=$1"; then`,
  '    kill -s "$2" "${dir#/proc/}" 2>/dev/null',
  '  fi',
  'done',
  'true',
].join('\n');
