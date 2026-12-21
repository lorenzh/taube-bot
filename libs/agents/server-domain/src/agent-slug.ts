import { AGENT_ID_MAX_LENGTH, AGENTS_ERROR, TAUBE_AGENT_ID } from '@taube-bot/agents/contracts';
import { AgentId, err, ok, type Result } from '@taube-bot/shared/contracts';

// German letters that NFKD does not split into a base letter and a mark.
const TRANSLITERATION: Readonly<Record<string, string>> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' };

/** First suffix for a second agent with the same slug: `mira`, `mira-2`, `mira-3`, … */
const FIRST_SUFFIX = 2;

/** `Jörg Müller` → `joerg-mueller`: lowercase letters and digits joined by single dashes. */
export function slugFromName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[äöüß]/g, (letter) => TRANSLITERATION[letter] ?? letter)
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .split(/[^a-z0-9]+/)
    .filter((part) => part.length > 0)
    .join('-');
}

/**
 * `slug` plus `suffix` in at most `AGENT_ID_MAX_LENGTH` characters: the slug is cut, and a dash
 * the cut leaves at its end goes, so the ID keeps single dashes between letters and digits.
 */
function withSuffix(slug: string, suffix: string): string {
  const base = slug.slice(0, AGENT_ID_MAX_LENGTH - suffix.length).replace(/-$/, '');
  return `${base}${suffix}`;
}

export type AgentIdError = typeof AGENTS_ERROR.invalidName | typeof AGENTS_ERROR.reservedId;

/**
 * The immutable ID of a new agent from its first name (spec §9.1). A taken slug gets the
 * first free suffix; `taube` belongs to the built-in agent and is refused. Long slugs are cut
 * to fit the launcher's container names (spec §8.1).
 */
export function chooseAgentId(
  name: string,
  isTaken: (id: string) => boolean,
): Result<AgentId, AgentIdError> {
  const slug = slugFromName(name);
  if (slug.length === 0) return err(AGENTS_ERROR.invalidName);
  if (slug === TAUBE_AGENT_ID) return err(AGENTS_ERROR.reservedId);
  let candidate = withSuffix(slug, '');
  for (let suffix = FIRST_SUFFIX; isTaken(candidate); suffix += 1) {
    candidate = withSuffix(slug, `-${suffix}`);
  }
  return ok(AgentId.parse(candidate));
}
