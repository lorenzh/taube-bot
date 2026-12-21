import { INTERPRETERS } from './vault.constants';

/** A version suffix such as in `python3` or `perl5.36`; the binary is still the interpreter. */
const VERSION_SUFFIX = /^[0-9.]*$/;

/** Whether a program name is one of `INTERPRETERS`, also with a version suffix. */
export function isInterpreter(program: string): boolean {
  return INTERPRETERS.some(
    (name) => program.startsWith(name) && VERSION_SUFFIX.test(program.slice(name.length)),
  );
}

/** The shells and interpreters in a program list; the app warns about each (spec §5.2). */
export function interpretersIn(programs: readonly string[]): string[] {
  return programs.filter(isInterpreter);
}
