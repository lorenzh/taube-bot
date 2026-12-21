/**
 * Server-owned parts of a rendered instruction file sit between these markers, so agents and
 * people can see where the fixed rules end and the user's instruction begins (spec §9.3).
 * The server renders the whole file from the database before each start; the markers do not
 * protect text an agent writes into the file.
 */
export function managedBlock(name: string, body: string): string {
  return `<!-- taube-bot:${name}:begin -->\n${body}<!-- taube-bot:${name}:end -->\n`;
}

/** The user's instruction unchanged below the block; only a missing last newline is added. */
export function withInstruction(block: string, instruction: string): string {
  if (instruction.length === 0) return block;
  return `${block}\n${instruction}${instruction.endsWith('\n') ? '' : '\n'}`;
}
